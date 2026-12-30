import { AppError } from '../domain';
import { createWorld } from '../testing/harness';

const noPicture = async (): Promise<undefined> => undefined;

describe('Error log', () => {
  it('forgets entries after 90 days, once a site owner opens the app', async () => {
    const world = createWorld();
    const errors = world.as('rita').services.errors;
    await errors.record(new AppError('unexpected', 'Old fault'), '/tickets', noPicture);
    world.db.tables.errorLog[0].at = '2020-01-01T00:00:00Z';
    await errors.record(new AppError('unexpected', 'New fault'), '/tickets', noPicture);

    await errors.cleanUp();
    expect(world.db.tables.errorLog).toHaveLength(2);

    await world.as('sue').services.errors.cleanUp();
    expect(world.db.tables.errorLog.map(entry => entry.message)).toEqual(['New fault']);
  });
});
