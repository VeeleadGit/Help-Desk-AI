/** A small reader for the OData filters that the stores send. Throws on anything it does not know. */
export type Read = (column: string) => unknown;

export type Node =
  | { kind: 'and' | 'or'; left: Node; right: Node }
  | { kind: 'compare'; column: string; operator: string; value: unknown }
  | { kind: 'contains'; column: string; value: string };

export function parseFilter(source: string): Node {
  const tokens = source.match(/datetime'[^']*'|'(?:[^']|'')*'|[(),]|[^\s(),]+/g) ?? [];
  let position = 0;
  const next = (): string => {
    const token = tokens[position++];
    if (token === undefined) {
      throw new Error(`Unexpected end: ${source}`);
    }
    return token;
  };
  const expect = (token: string): void => {
    const found = next();
    if (found !== token) {
      throw new Error(`Expected ${token}, found ${found}: ${source}`);
    }
  };
  const literal = (token: string): unknown => {
    if (token === 'null') {
      return null;
    }
    if (/^datetime'/.test(token)) {
      const time = Date.parse(token.slice(9, -1));
      if (isNaN(time)) {
        throw new Error(`Bad date: ${token}`);
      }
      return new Date(time);
    }
    if (token.charAt(0) === "'") {
      return token.slice(1, -1).replace(/''/g, "'");
    }
    if (!isNaN(Number(token))) {
      return Number(token);
    }
    throw new Error(`Bad value: ${token}`);
  };
  const primary = (): Node => {
    const token = next();
    if (token === '(') {
      const inner = or();
      expect(')');
      return inner;
    }
    if (token === 'substringof') {
      expect('(');
      const value = String(literal(next()));
      expect(',');
      const column = next();
      expect(')');
      return { kind: 'contains', column, value };
    }
    const operator = next();
    if (['eq', 'ne', 'lt', 'le', 'gt', 'ge'].indexOf(operator) < 0) {
      throw new Error(`Bad operator ${operator}: ${source}`);
    }
    return { kind: 'compare', column: token, operator, value: literal(next()) };
  };
  const chain = (kind: 'and' | 'or', inner: () => Node): (() => Node) => () => {
    let left = inner();
    while (tokens[position] === kind) {
      position++;
      left = { kind, left, right: inner() };
    }
    return left;
  };
  const and = chain('and', primary);
  function or(): Node {
    return chain('or', and)();
  }
  const result = or();
  if (position < tokens.length) {
    throw new Error(`Unexpected ${tokens[position]}: ${source}`);
  }
  return result;
}

export function evaluate(node: Node, read: Read): boolean {
  switch (node.kind) {
    case 'and': return evaluate(node.left, read) && evaluate(node.right, read);
    case 'or': return evaluate(node.left, read) || evaluate(node.right, read);
    case 'contains': return String(read(node.column) ?? '').toLowerCase().indexOf(node.value.toLowerCase()) >= 0;
    default: {
      const stored = read(node.column);
      const actual = simple(node.value instanceof Date && stored ? new Date(String(stored)) : stored);
      const wanted = simple(node.value);
      const isEmpty = actual === null || actual === '';
      if (wanted === null) {
        return node.operator === 'eq' ? isEmpty : !isEmpty;
      }
      if (isEmpty) {
        // SharePoint leaves empty columns out of every comparison, also of "not equal".
        return false;
      }
      const [a, b] = typeof wanted === 'number' ? [Number(actual), wanted] : [String(actual).toLowerCase(), wanted.toLowerCase()];
      switch (node.operator) {
        case 'eq': return a === b;
        case 'ne': return a !== b;
        case 'lt': return a < b;
        case 'le': return a <= b;
        case 'gt': return a > b;
        default: return a >= b;
      }
    }
  }
}

function simple(value: unknown): string | number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  return typeof value === 'number' ? value : String(value);
}

export function columnsOf(node: Node): string[] {
  if (node.kind === 'compare' || node.kind === 'contains') {
    return [node.column];
  }
  return [...columnsOf(node.left), ...columnsOf(node.right)];
}

/** Conditions that must all be true. */
export function conjuncts(node: Node): Node[] {
  return node.kind === 'and' ? [...conjuncts(node.left), ...conjuncts(node.right)] : [node];
}
