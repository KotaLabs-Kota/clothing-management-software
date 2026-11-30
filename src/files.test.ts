import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { packShopFile, readShopFile } from './files';
describe('simple shop files', () => {
  it('saves and reopens a packaged design without editing code', async () => {
    const value = { app: 'kotalabs-design', version: 1, title: 'Blue shirt' };
    const blob = await packShopFile(value, 'design.data');
    expect(blob.type).toBe('application/zip');
    expect(await readShopFile(blob, 'design.data', 10000)).toEqual(value);
  });
  it('keeps older saved files readable', async () => {
    const value = { app: 'kotalabs', version: 1 };
    expect(await readShopFile(new Blob([JSON.stringify(value)]), 'records.data', 10000)).toEqual(
      value,
    );
  });
  it('rejects a design selected as a shop backup', async () => {
    await expect(
      readShopFile(
        await packShopFile({ app: 'kotalabs-design' }, 'design.data'),
        'records.data',
        10000,
      ),
    ).rejects.toThrow('Choose a saved KotaLabs file');
  });
  it('rejects invalid files with owner-friendly instructions', async () => {
    await expect(readShopFile(new Blob(['not a backup']), 'records.data', 10000)).rejects.toThrow(
      'there is no need to open or edit it yourself',
    );
  });
  it('bounds both compressed input and expanded data', async () => {
    await expect(readShopFile(new Blob(['123456789']), 'records.data', 4)).rejects.toThrow(
      'too large',
    );
    const zipped = await new JSZip()
      .file('records.data', JSON.stringify('x'.repeat(200000)))
      .generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    expect(zipped.length).toBeLessThan(2000);
    await expect(readShopFile(new Blob([zipped]), 'records.data', 2000)).rejects.toThrow(
      'could not be opened',
    );
  });
});
