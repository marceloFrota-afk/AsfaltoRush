import assert from 'node:assert/strict';
import { StorageManager } from '../src/systems/StorageManager.js';

const original = StorageManager.exportSave();
assert.equal(original.format, 'asfalto-rush-save');
assert.equal(original.version, 1);
const replacement = structuredClone(original);
replacement.data['asfaltoRush.settings.v1'].musicOn = false;
replacement.data['asfaltoRush.records.v1'].endless = { score: 321, distance: 654 };

StorageManager.importSave(replacement);
assert.equal(StorageManager.getSettings().musicOn, false);
assert.deepEqual(StorageManager.getRecord('endless'), { score: 321, distance: 654 });

const afterImport = StorageManager.exportSave();
assert.throws(() => StorageManager.importSave({ ...replacement, version: 99 }), /inválido/);
const invalidSettings = structuredClone(replacement);
invalidSettings.data['asfaltoRush.settings.v1'].masterVolume = 3;
assert.throws(() => StorageManager.importSave(invalidSettings), /inválido/);
assert.deepEqual(StorageManager.exportSave(), afterImport);

console.log('save import/export tests passed');
