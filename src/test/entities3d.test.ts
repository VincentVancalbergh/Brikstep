/**
 * Tests for the 3D Entities workflow (src/pipeline/entities3d.ts), its ComfyUI workflow, and how
 * the models are stored in the design document.
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { Entity, createEmptyDesign } from '../model/designDocument';
import { addModel, checkFaces, chooseModel, modelNotReadyReason, modelOptions, previewPath, sourcePicture } from '../pipeline/entities3d';
import { buildTrellisWorkflow } from '../ai/comfyui';
import { parseGdd, serializeGdd } from '../gdd/markdown';

function knight(changes: Partial<Entity> = {}): Entity {
  return { id: 'knight', name: 'Knight', description: 'A knight', visualHints: [], animations: [], soundEffects: [], mechanics: {}, visualType: '3D', ...changes };
}
const crop = { x: 1, y: 2, width: 30, height: 40 };
const art = (tPoses: string[]) => ({ prompts: [], conceptImages: [{ value: 'concept.png', chosen: true }], crop, tPoses: tPoses.map((value, i) => ({ value, chosen: i === 0 })) });

describe('sourcePicture', () => {
  it('prefers the chosen T-pose, then a linked T-Pose, then the concept image when that is allowed', () => {
    const files = [{ name: 'Old', type: 'T-pose', path: '../old.png' }];
    assert.equal(sourcePicture(knight({ conceptArt: art(['t.png']), files }), true)?.path, 't.png');
    assert.equal(sourcePicture(knight({ conceptArt: art([]), files }), true)?.path, '../old.png');
    assert.equal(sourcePicture(knight({ conceptArt: art([]) }), false), undefined);
    assert.deepEqual(sourcePicture(knight({ conceptArt: art([]) }), true), { path: 'concept.png', label: 'Concept image', crop });
  });

  it('says why an entity cannot get a model yet', () => {
    assert.match(modelNotReadyReason(knight(), false) ?? '', /T-pose/);
    assert.match(modelNotReadyReason(knight({ visualType: 'Vector', conceptArt: art(['t.png']) }), false) ?? '', /3D type/);
    assert.equal(modelNotReadyReason(knight({ visualType: 'Cloth', conceptArt: art(['t.png']) }), false), undefined);
  });
});

describe('models of an entity', () => {
  it('chooses the first model, offers linked models, and stores a linked one once it is chosen', () => {
    const e = knight({ files: [{ name: 'Made before', type: 'High-Poly Model', path: '../old.glb' }, { name: 'Picture', type: 'Concept', path: 'c.png' }] });
    addModel(e, 'a.glb');
    addModel(e, 'b.glb');
    assert.deepEqual(modelOptions(e).map(o => [o.value, o.chosen, o.linked?.name]), [['a.glb', true, undefined], ['b.glb', false, undefined], ['../old.glb', false, 'Made before']]);
    chooseModel(e, '../old.glb');
    chooseModel(e, '../old.glb');
    assert.deepEqual(e.models, [{ value: 'a.glb', chosen: false }, { value: 'b.glb', chosen: false }, { value: '../old.glb', chosen: true }]);
    assert.equal(modelOptions(e).length, 3);
    assert.throws(() => chooseModel(e, 'gone.glb'), RangeError);
  });

  it('refuses an image where a model link belongs, and two chosen models', () => {
    const doc = createEmptyDesign();
    doc.entities = [knight({ models: [{ value: 'a.glb', chosen: true }, { value: 'b.glb', chosen: false }] })];
    const text = serializeGdd(doc);
    assert.match(text, /#### 3D models\n\n- \[x\] \[Model 1\]\(a\.glb\)\n- \[ \] \[Model 2\]\(b\.glb\)/);
    assert.throws(() => parseGdd(text.replace('[Model 1]', '![Model 1]')), /Expected a link/);
    assert.throws(() => parseGdd(text.replace('- [ ] [Model 2]', '- [x] [Model 2]')), /Only one item/);
  });

  it('keeps the preview next to the model, and the number of faces in a sensible range', () => {
    assert.equal(previewPath('assets/v1.2/model-1.glb'), 'assets/v1.2/model-1.png');
    assert.deepEqual([checkFaces(NaN, 50000), checkFaces(3, 1), checkFaces(1e9, 1), checkFaces(1234.4, 1)], [50000, 500, 1000000, 1234]);
  });
});

describe('buildTrellisWorkflow', () => {
  type Graph = Record<string, { class_type: string; inputs: Record<string, unknown> }>;

  it('only links to nodes that exist, with and without a crop', () => {
    for (const graph of [buildTrellisWorkflow('t.png', 1), buildTrellisWorkflow('t.png', 1, 2000, 'x', 'm', crop)] as Graph[]) {
      for (const node of Object.values(graph)) {
        for (const input of Object.values(node.inputs)) {
          if (Array.isArray(input)) { assert.ok(graph[input[0] as string], `${node.class_type} links to ${input[0]}`); }
        }
      }
    }
  });

  it('uses the crop and the number of faces', () => {
    const graph = buildTrellisWorkflow('t.png', 1, 2000, 'x', 'm', crop) as Graph;
    assert.deepEqual(graph['14'].inputs, { image: ['10', 0], ...crop });
    assert.deepEqual(graph['11'].inputs.image, ['14', 0]);
    assert.equal(graph['51'].inputs.target_face_count, 2000);
    assert.equal((buildTrellisWorkflow('t.png', 1) as Graph)['14'], undefined);
  });
});
