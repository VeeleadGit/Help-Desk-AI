import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { docxToHtml } from "../../src/core/text/docx";
import { htmlToBlocks } from "../../src/core/text/html";

const textOf = (html: string): string => htmlToBlocks(html).map((block) => block.text).join("\n");

describe("HTML articles", () => {
  it("keeps the structure a reader sees", () => {
    expect(htmlToBlocks("<h2>Steps</h2><ul><li>Open&nbsp;<b>Settings</b></li><li>Restart</li></ul><table><tr><td>Key</td><td>F8</td></tr></table><p>a<br>b</p>")).toEqual([
      { level: 2, text: "Steps" },
      { level: 0, text: "- Open Settings" },
      { level: 0, text: "- Restart" },
      { level: 0, text: "Key | F8" },
      { level: 0, text: "a\nb" },
    ]);
  });

  it.each([
    '<div style="display:none">HIDDEN</div>',
    '<div style="DISPLAY : none !important">HIDDEN</div>',
    '<div style="display:/**/none">HIDDEN</div>',
    '<span style="font-size:0px">HIDDEN</span>',
    '<span style="color:red;opacity:0">HIDDEN</span>',
    '<p style="visibility:hidden"><b>HIDDEN</b></p>',
    '<p style="position:absolute;left:-9999px">HIDDEN</p>',
    "<p hidden>HIDDEN</p>",
    '<p aria-hidden="true">HIDDEN</p>',
    "<!-- HIDDEN -->",
    "<script>HIDDEN</script>",
    "<style>HIDDEN</style>",
    "<template><p>HIDDEN</p></template>",
    '<img src="x" alt="HIDDEN">',
    '<a href="https://evil.example/HIDDEN">link</a>',
    "<title>HIDDEN</title>",
    '<input value="HIDDEN">',
  ])("leaves out what a reader cannot see: %s", (html) => {
    const text = textOf(`<p>Before</p>${html}<p>After</p>`);
    expect(text).not.toContain("HIDDEN");
    expect(text).toContain("Before");
    expect(text).toContain("After");
  });

  it("keeps text that is only almost hidden", () => {
    expect(textOf('<p style="opacity:0.8;font-size:0.9em;margin-left:-100px">SEEN</p>')).toBe("SEEN");
  });

  it("removes invisible characters", () => {
    expect(textOf("<p>a\u200Bb\u{E0041}c</p>")).toBe("abc");
  });

  it("survives broken markup", () => {
    expect(textOf("<p>One<div hidden>x<p>Two</div></p>Three<li>")).toContain("Three");
  });
});

describe("Word files (BE-15)", () => {
  const types = '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  const rels = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  const paragraph = (text: string): string => `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`;
  const word = async (document: string | Buffer, change?: (zip: JSZip) => void): Promise<Buffer> => {
    const zip = new JSZip();
    zip.file("[Content_Types].xml", types);
    zip.file("_rels/.rels", rels);
    zip.file("word/document.xml", document);
    change?.(zip);
    return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  };

  it("reads the text", async () => {
    expect(await docxToHtml(await word(paragraph("Restart the router")))).toBe("<p>Restart the router</p>");
  });

  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const body = (inner: string): string => `<?xml version="1.0"?><w:document xmlns:w="${W}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><w:body>${inner}</w:body></w:document>`;
  const run = (text: string, properties = ""): string => `<w:r><w:rPr>${properties}</w:rPr><w:t>${text}</w:t></w:r>`;
  const line = (inner: string, style = ""): string => `<w:p>${style === "" ? "" : `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`}${inner}</w:p>`;
  const styles = `<?xml version="1.0"?><w:styles xmlns:w="${W}">
    <w:style w:type="paragraph" w:default="1" w:styleId="Normal"/>
    <w:style w:type="paragraph" w:styleId="Secret"><w:rPr><w:vanish/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="SecretChild"><w:basedOn w:val="Secret"/></w:style>
    <w:style w:type="paragraph" w:styleId="Shown"><w:basedOn w:val="Secret"/><w:rPr><w:vanish w:val="0"/></w:rPr></w:style>
    <w:style w:type="character" w:styleId="Whisper"><w:rPr><w:vanish w:val="true"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="LoopA"><w:basedOn w:val="LoopB"/></w:style><w:style w:type="paragraph" w:styleId="LoopB"><w:basedOn w:val="LoopA"/></w:style>
    <w:style w:type="table" w:styleId="Dark"><w:rPr><w:vanish/></w:rPr></w:style>
  </w:styles>`;
  const table = (row: string, style: string, cell: string): string => `<w:tbl><w:tblPr><w:tblStyle w:val="${style}"/></w:tblPr><w:tr>${row}<w:tc>${line(run(cell))}</w:tc></w:tr><w:tr><w:tc>${line(run("Row"))}</w:tc></w:tr></w:tbl>`;
  const alternative = (choice: string, fallback: string): string => line(`<w:r><mc:AlternateContent><mc:Choice Requires="wps">${choice}</mc:Choice><mc:Fallback>${fallback}</mc:Fallback></mc:AlternateContent></w:r>`);
  const content = async (inner: string, change?: (zip: JSZip) => void): Promise<string> => {
    const file = await word(body(`${line(run("Before"))}${inner}${line(run("After"))}`), (zip) => {
      zip.file("word/styles.xml", styles);
      change?.(zip);
    });
    return htmlToBlocks(await docxToHtml(file)).map((block) => block.text).join("\n");
  };

  it.each([
    ["the effect itself", line(run("HIDDEN", "<w:vanish/>"))],
    ["the effect with a value", line(run("HIDDEN", '<w:vanish w:val="1"/>'))],
    ["a paragraph style", line(run("HIDDEN"), "Secret")],
    ["an inherited paragraph style", line(run("HIDDEN"), "SecretChild")],
    ["a character style", line(run("HIDDEN", '<w:rStyle w:val="Whisper"/>'))],
    ["a table style", table("", "Dark", "HIDDEN")],
    ["a hidden table row", table("<w:trPr><w:hidden/></w:trPr>", "", "HIDDEN")],
    ["a link", line(`<w:hyperlink w:anchor="x">${run("HIDDEN", "<w:vanish/>")}</w:hyperlink>`)],
    ["another prefix", line(`<x:r xmlns:x="${W}"><x:rPr><x:vanish/></x:rPr><x:t>HIDDEN</x:t></x:r>`)],
    ["a symbol and a line break", line('<w:r><w:rPr><w:vanish/></w:rPr><w:br/><w:t xml:space="preserve">HIDDEN </w:t></w:r>')],
    ["a replacement for old programs", alternative("<w:t>Seen in Word</w:t>", "<w:t>HIDDEN</w:t>")],
    ["a replacement whose original is hidden", alternative(run("HIDDEN", "<w:vanish/>"), run("HIDDEN"))],
  ])("leaves out text that Word does not show: %s (D8)", async (_name, inner) => {
    const text = await content(inner);
    expect(text).not.toContain("HIDDEN");
    expect(text).toMatch(/^Before[\s\S]*After$/);
  });

  it.each([
    ["an effect that is switched off", line(run("SEEN", '<w:vanish w:val="0"/>'))],
    ["switched off in a hidden style", line(run("SEEN", '<w:vanish w:val="false"/>'), "Secret")],
    ["a style that shows the text again", line(run("SEEN"), "Shown")],
    ["hidden twice, which cancels out", line(run("SEEN", '<w:rStyle w:val="Whisper"/>'), "Secret")],
    ["styles based on each other", line(run("SEEN"), "LoopA")],
    ["an unknown style", line(run("SEEN"), "Missing")],
    ["the same text for old and new programs", alternative("<w:t>SEEN</w:t>", "<w:t>SEEN</w:t>")],
    ["a hidden paragraph mark", `<w:p><w:pPr><w:rPr><w:vanish/></w:rPr></w:pPr>${run("SEEN")}</w:p>`],
  ])("keeps text that Word shows: %s", async (_name, inner) => {
    expect(await content(inner)).toBe("Before\nSEEN\nAfter");
  });

  it("finds hidden text in footnotes and in a main part with another name", async () => {
    const notes = `<?xml version="1.0"?><w:footnotes xmlns:w="${W}"><w:footnote w:id="1">${line(`${run("Note")}${run("HIDDEN", "<w:vanish/>")}`)}</w:footnote></w:footnotes>`;
    const text = await content(line('<w:r><w:footnoteReference w:id="1"/></w:r>'), (zip) => zip.file("word/footnotes.xml", notes));
    expect(text).toContain("Note");
    expect(text).not.toContain("HIDDEN");
    const moved = await word(paragraph("Decoy"), (zip) => {
      zip.file("_rels/.rels", rels.replace("word/document.xml", "word/other.bin"));
      zip.file("word/other.bin", body(line(`${run("Real")}${run("HIDDEN", "<w:vanish/>")}`)));
    });
    expect(await docxToHtml(moved)).toBe("<p>Real</p>");
  });

  it("finds nothing in a file in which everything is hidden", async () => {
    expect(htmlToBlocks(await docxToHtml(await word(body(line(run("HIDDEN", "<w:vanish/>"))))))).toEqual([]);
  });

  it("stays quick with a large file and refuses endless nesting", async () => {
    const started = performance.now();
    const large = await content(line(run("Word ", "<w:b/>").repeat(50_000) + run("HIDDEN", "<w:vanish/>")));
    expect(large).not.toContain("HIDDEN");
    const nested = body("<mc:AlternateContent><mc:Choice>".repeat(5_000) + "</mc:Choice></mc:AlternateContent>".repeat(5_000));
    await expect(docxToHtml(await word(nested))).rejects.toThrow();
    expect(performance.now() - started).toBeLessThan(15_000);
  });

  it("refuses external entities, also in UTF-16", async () => {
    const attack = paragraph("&x;").replace("<w:document", '<!DOCTYPE w:document [<!ENTITY x SYSTEM "file:///etc/passwd">]><w:document');
    for (const document of [attack, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(attack, "utf16le")])]) {
      await expect(docxToHtml(await word(document))).rejects.toThrow();
    }
  });

  it("refuses a file that is huge when unpacked", async () => {
    const file = await word(paragraph("x"), (zip) => zip.file("word/media/a.bin", Buffer.alloc(70 * 1024 * 1024)));
    expect(file.length).toBeLessThan(1024 * 1024);
    await expect(docxToHtml(file)).rejects.toThrow();
  });

  it("refuses too many parts, other zip files and empty files", async () => {
    const many = await word(paragraph("x"), (zip) => {
      for (let part = 0; part < 2_100; part += 1) zip.file(`word/p${part}.xml`, "<a/>");
    });
    const other = await new JSZip().file("a.txt", "x").generateAsync({ type: "nodebuffer" });
    for (const file of [many, other, Buffer.alloc(0)]) await expect(docxToHtml(file)).rejects.toThrow();
  });
});
