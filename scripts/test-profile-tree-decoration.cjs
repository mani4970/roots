/* Offline checks against the actual catalog, equipment handlers, React preview
 * and canvas avatar export. DOM, image loading and Supabase are test doubles;
 * no network requests, real database writes or production changes occur.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const ROOT = path.resolve(process.env.ROOTS_TREE_TEST_ROOT || path.join(__dirname, '..'));
const TREE = 'advent_2026_tree';
// Approved WebP artwork's opaque (alpha >= 128) bounds. Faint export noise is
// not part of the animal's feet; every refreshed pet keeps the 1268px floor.
const REFRESHED_PET_BOUNDS = {
  shared_pet_10:[710,1005,907,1268], shared_pet_11:[734,968,926,1268],
  shared_pet_12:[630,978,907,1268], shared_pet_13:[655,981,910,1268],
  shared_pet_14:[711,872,925,1268],
};
const plain = value => JSON.parse(JSON.stringify(value));
const source = fs.readFileSync(path.join(ROOT, 'components/HeartShopModal.tsx'), 'utf8');
const ast = ts.createSourceFile('HeartShopModal.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function nodeWhere(predicate, label) {
  let found;
  function visit(node) { if (!found && predicate(node)) found = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(found, `Missing actual shop ${label}`); return found;
}
function compile(code, fileName = 'actual.tsx') {
  return ts.transpileModule(code, { fileName, compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
}
function actualFunction(name) {
  return compile(nodeWhere(node => ts.isFunctionDeclaration(node) && node.name?.text === name, name).getText(ast));
}
function actualVariable(name) {
  return nodeWhere(node => ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name,
    name).initializer.getText(ast);
}
const near = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-8, `${label}: ${a} != ${b}`);

function environment() {
  const canvases = [];
  class ImageDouble {
    set src(value) { this._src = value; queueMicrotask(() => this.onload?.()); }
    get src() { return this._src; }
  }
  const document = { createElement(tag) {
    assert.equal(tag, 'canvas');
    let matrix = [1, 0, 0, 1, 0, 0]; const stack = [], draws = [];
    const canvas = { width: 0, height: 0, draws,
      toBlob(callback) { callback(new Blob(['offline image'], { type: 'image/png' })); },
      getContext(kind) { assert.equal(kind, '2d'); return context; },
    };
    const multiply = next => {
      const [a, b, c, d, e, f] = matrix, [g, h, i, j, k, l] = next;
      matrix = [a*g+c*h, b*g+d*h, a*i+c*j, b*i+d*j, a*k+c*l+e, b*k+d*l+f];
    };
    const context = {
      save() { stack.push([...matrix]); }, restore() { matrix = stack.pop(); },
      translate(x, y) { multiply([1, 0, 0, 1, x, y]); }, scale(x, y) { multiply([x, 0, 0, y, 0, 0]); },
      drawImage(image, ...args) { draws.push({ src: image.src, canvas: image.draws ? image : null, args, matrix: [...matrix] }); },
      createRadialGradient() { return { addColorStop() {} }; }, fillRect() {},
    };
    canvases.push(canvas); return canvas;
  } };
  const context = vm.createContext({ console, URL, URLSearchParams, Blob, setTimeout, clearTimeout,
    document, Image: ImageDouble,
  });
  const cache = new Map();
  const jsx = (type, props, key) => ({ type, props: { ...props, key } });
  function load(relative) {
    const file = path.resolve(ROOT, relative);
    assert.ok(file.startsWith(ROOT + path.sep), 'Load only actual project modules');
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    const code = compile(fs.readFileSync(file, 'utf8'), file);
    vm.runInContext(`(function(require,module,exports){${code}\n})`, context, { filename: file })(id => {
      if (id === 'react') return { useRef: current => ({ current }) };
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'fragment' };
      assert.ok(id.startsWith('@/') || id.startsWith('./'), `Unexpected dependency ${id}`);
      let target = id.startsWith('@/') ? path.join(ROOT, id.slice(2)) : path.resolve(path.dirname(file), id);
      if (!/\.tsx?$/.test(target)) target += fs.existsSync(`${target}.ts`) ? '.ts' : '.tsx';
      return load(target);
    }, module, module.exports);
    return module.exports;
  }
  return { context, canvases, load };
}
const env = environment();
const catalog = env.load('lib/heartShopCatalog.ts');
const items = env.load('lib/heartShopItems.ts');
const layout = env.load('lib/profileCharacter.ts');
const text = env.load('lib/profileCharacterText.ts');
const advent = env.load('lib/adventHeartShop.ts');
const avatar = env.load('lib/profileAvatar.ts');
const preview = env.load('components/ProfileCharacterPreview.tsx').default;
const art = env.load('components/HeartShopItemArt.tsx').default;
const shop = env.load('lib/heartShop.ts');

function modalContext(extra = {}) {
  const context = vm.createContext({ console, Symbol, ...catalog, ...items, ...shop, ...extra });
  vm.runInContext(compile(`const CHARACTER_CATEGORY_SLOT = ${actualVariable('CHARACTER_CATEGORY_SLOT')};`), context);
  for (const name of ['isCharacterItemInCategory', 'isOwnedCharacterItemInCategory', 'getCharacterPreviewLayers'])
    vm.runInContext(actualFunction(name), context);
  return context;
}
function renderedImages(tree) {
  const images = [];
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    if (node.type === 'img') images.push(node);
    visit(node.props?.children);
  }
  visit(tree); return images;
}
function cssLayerMatrix(style) {
  if (!style.transform) return [1, 0, 0, 1, 0, 0];
  const origin = style.transformOrigin.match(/^([\d.+-]+)% ([\d.+-]+)%$/);
  const transform = style.transform.match(/^translate\(([\d.+-]+)%, ([\d.+-]+)%\) scale\(([\d.+-]+)\)$/);
  assert.ok(origin && transform, `Supported actual preview transform: ${style.transform}`);
  const ox = Number(origin[1]) / 100 * 1086, oy = Number(origin[2]) / 100 * 1448;
  const tx = Number(transform[1]) / 100 * 1086, ty = Number(transform[2]) / 100 * 1448, scale = Number(transform[3]);
  return [scale, 0, 0, scale, tx + ox * (1-scale), ty + oy * (1-scale)];
}
function layerBoundsInPreview(rendered, image, width, sourceBounds) {
  const aspect = rendered.props.style.aspectRatio.split('/').map(Number);
  const height = width * aspect[1] / aspect[0], style = image.props.style;
  const percent = (value, size) => value === undefined ? 0 : Number.parseFloat(value) / 100 * size;
  const renderWidth = percent(style.width, width), renderHeight = percent(style.height, height);
  const left = percent(style.left, width), top = percent(style.top, height);
  const matrix = cssLayerMatrix(style);
  const xs = [sourceBounds[0],sourceBounds[2]].map(x => left + (x*matrix[0] + matrix[4]) * renderWidth/1086);
  const ys = [sourceBounds[1],sourceBounds[3]].map(y => top + (y*matrix[3] + matrix[5]) * renderHeight/1448);
  return { left:Math.min(...xs), right:Math.max(...xs), top:Math.min(...ys), bottom:Math.max(...ys), width, height };
}
function layerBoundsInCanvas(draw, bounds) {
  const [a,b,c,d,e,f]=draw.matrix,points=[];
  for (const x of [bounds[0],bounds[2]]) for (const y of [bounds[1],bounds[3]]) points.push([a*x+c*y+e,b*x+d*y+f]);
  return {left:Math.min(...points.map(p=>p[0])),right:Math.max(...points.map(p=>p[0])),
    top:Math.min(...points.map(p=>p[1])),bottom:Math.max(...points.map(p=>p[1]))};
}
function inside(bounds,width,height,label) {
  assert.ok(bounds.left>=-1e-8 && bounds.top>=-1e-8 && bounds.right<=width+1e-8 && bounds.bottom<=height+1e-8,
    `${label} is fully within ${width}x${height}: ${JSON.stringify(bounds)}`);
}
function owned(itemId, isEnabled = true) {
  return { itemId, isEnabled, pricePaid: 0, purchasedAt: '2026-12-11T12:00:00Z' };
}

async function run() {
  const passed = [], failed = [];
  async function test(name, action) {
    try { await action(); passed.push(name); }
    catch (error) { failed.push({ name, error }); }
  }
  await test('tree is one stable reward-only decoration while all pets stay pets', () => {
    assert.equal(items.getCharacterItemSlot(TREE), 'decoration');
    assert.equal(advent.getAdventHeartShopItemMetadata(TREE).slot, 'decoration');
    const tree = catalog.getHeartShopCatalogItem(TREE);
    assert.equal(tree.id, TREE); assert.equal(tree.avatarType, 'shared');
    assert.equal(tree.rewardOnly, true); assert.equal(tree.price, 0);
    assert.ok(tree.zIndex >= 0, 'Decorations must not become square backgrounds');
    assert.ok(tree.layerPath.includes('/advent-2026/tree.webp'));
    assert.deepEqual(plain(tree.previewCrop), { x: 665, y: 728, width: 300, height: 540 });
    for (let i=1; i<=14; i++) assert.equal(items.getCharacterItemSlot(`shared_pet_${String(i).padStart(2, '0')}`), 'pet');
    for (const id of ['advent_2026_sheep', 'advent_2026_snowman']) assert.equal(items.getCharacterItemSlot(id), 'pet');
    for (const [id, price] of [['shared_pet_10',150],['shared_pet_11',100],['shared_pet_12',150],['shared_pet_13',150],['shared_pet_14',150]]) {
      assert.equal(catalog.getHeartShopCatalogItem(id).price, price);
      const number=Number(id.slice(-2)),item=catalog.getHeartShopCatalogItem(id);
      assert.equal(item.newPriority,14000-number); assert.equal(item.sortOrder,793+number-10);
      const ko=['곰도리','토토','코코','레오','롱이'][number-10],other=['Gomdori','Toto','Coco','Leo','Longi'][number-10];
      for (const lang of ['ko','en','de','fr','es']) assert.equal(text.getProfileCharacterItemText(id,lang).name,lang==='ko'?ko:other);
    }
  });
  await test('decoration category, item text and full tree thumbnail work in five languages', () => {
    const c = modalContext(), tree = catalog.getHeartShopCatalogItem(TREE);
    assert.equal(c.isCharacterItemInCategory(tree, 'decorations'), true);
    assert.equal(c.isOwnedCharacterItemInCategory(tree, 'decorations'), true);
    assert.equal(c.isOwnedCharacterItemInCategory(tree, 'pets'), false);
    for (const lang of ['ko','en','de','fr','es']) {
      const copy = text.getProfileCharacterText(lang);
      assert.ok(copy.categories.decorations);
      const itemCopy = text.getProfileCharacterItemText(TREE, lang);
      assert.equal(itemCopy.description, copy.categories.decorations);
      assert.equal(itemCopy.name, advent.getAdventHeartShopItemMetadata(TREE).names[lang]);
    }
    const thumbnail = art({ item: tree, alt: 'tree', maxWidth: 100, maxHeight: 100 });
    assert.equal(renderedImages(thumbnail).length, 1);
    assert.equal(renderedImages(thumbnail)[0].props.src, tree.layerPath);
  });
  await test('actual preview replacement keeps the independent tree and pet slots', () => {
    for (const avatarType of ['rootsman', 'rootswoman']) {
      const c = modalContext({ avatarType, currentLayers: catalog.getProfileCharacterLayersForItemIds(['shared_pet_10'], avatarType) });
      const withTree = c.getCharacterPreviewLayers(catalog.getHeartShopCatalogItem(TREE));
      assert.deepEqual(plain(withTree.map(layer => layer.id).sort()), ['shared_pet_10', TREE].sort());
      c.currentLayers = withTree;
      const switchedPet = c.getCharacterPreviewLayers(catalog.getHeartShopCatalogItem('shared_pet_11'));
      assert.deepEqual(plain(switchedPet.map(layer => layer.id).sort()), ['shared_pet_11', TREE].sort());
    }
  });
  await test('approved enlarged tree keeps its bottom center and pets retain their approved layout', () => {
    assert.equal(layout.getProfileCharacterLayerLayout({ id: 'rootsman_top_01', slot: 'top' }), null);
    for (const id of ['shared_pet_01','shared_pet_05','shared_pet_06','shared_pet_07','shared_pet_10','shared_pet_14']) {
      assert.deepEqual(plain(layout.getProfileCharacterLayerLayout({ id, slot: 'pet' })), plain(layout.getProfileCharacterPetLayout(id)));
    }
    const tree = layout.getProfileCharacterLayerLayout({ id: TREE, slot: 'decoration' });
    const originalTree = layout.getProfileCharacterPetLayout(TREE);
    near(tree.scale,1.44,'Tree is 20 percent larger than its previous 1.2 scale');
    near(tree.shiftX,37.4,'Tree horizontal shift');
    near(700+(815-700)*tree.scale+tree.shiftX,903,'Tree keeps its original bottom center');
    assert.equal(tree.groundY,originalTree.groundY,'Tree keeps its original ground anchor');
    assert.equal(tree.behindCharacter, true);
    assert.equal(tree.requiresSquareCanvas, true,'The enlarged tree needs uncropped square framing');
    const futureDecoration = layout.getProfileCharacterLayerLayout({ id: 'future_decoration_fixture', slot: 'decoration' });
    assert.ok(futureDecoration, 'Future decorations inherit the independent floor layout');
    for (const key of ['scale','shiftX','groundY']) assert.equal(futureDecoration[key],originalTree[key]);
    assert.equal(futureDecoration.behindCharacter,true);
    assert.equal(futureDecoration.requiresSquareCanvas,false,'Only the approved tree is enlarged');
  });

  await test('all five approved pets get fresh asset and avatar versions with complete thumbnails', () => {
    const refreshed = new Map([
      ['shared_pet_10',{x:630,y:890,width:396,height:396}],
      ['shared_pet_11',{x:665,y:940,width:345,height:345}],
      ['shared_pet_12',{x:561,y:943,width:412,height:360}],
      ['shared_pet_13',{x:590,y:929,width:394,height:358}],
      ['shared_pet_14',{x:602,y:854,width:432,height:432}],
    ]);
    for (let i=1;i<=14;i++) {
      const id=`shared_pet_${String(i).padStart(2,'0')}`;
      const item=catalog.getHeartShopCatalogItem(id), expected=refreshed.get(id);
      const version=layout.getProfileCharacterPetAssetVersion(id);
      const query=new URLSearchParams(item.layerPath.split('?')[1]??'');
      if (expected) {
        assert.equal(version,'20261213_donki_chichi_v1');
        assert.equal(query.get('v'),version,'Existing owners receive the refreshed image URL');
        assert.equal(layout.getProfileCharacterPetLayout(id).version,version,'Saved avatars receive the same refresh version');
        const thumbnail=art({item,alt:id,maxWidth:100,maxHeight:100});
        const image=renderedImages(thumbnail)[0],style=image.props.style;
        assert.equal(image.props.src,item.layerPath);
        const cropWidth=1086/(Number.parseFloat(style.width)/100),cropHeight=1448/(Number.parseFloat(style.height)/100);
        const cropX=-Number.parseFloat(style.left)/100*cropWidth,cropY=-Number.parseFloat(style.top)/100*cropHeight;
        for (const [actual,wanted,label] of [[cropX,expected.x,'x'],[cropY,expected.y,'y'],[cropWidth,expected.width,'width'],[cropHeight,expected.height,'height']])
          near(actual,wanted,`${id} thumbnail ${label}`);
      } else {
        assert.equal(version,null,`${id} artwork is unchanged`);
        assert.equal(query.get('v'),null,`${id} keeps its existing image URL`);
      }
    }
  });

  let renderCases = 0;
  await test('actual React preview and canvas export match for both avatars, shoes, backgrounds and every pet', async () => {
    const petIds = [...Array(14)].map((_,i) => `shared_pet_${String(i+1).padStart(2,'0')}`)
      .concat(['advent_2026_sheep','advent_2026_snowman']);
    for (const avatarType of ['rootsman','rootswoman']) {
      for (const pet of petIds) for (const background of [null,'shared_background_01','shared_background_15']) {
        const shoeVariants = avatarType === 'rootswoman' ? [null,'rootswoman_shoes_02','rootswoman_shoes_09'] : [null,'rootsman_shoes_01'];
        for (const shoe of shoeVariants) {
          const ids = [TREE, pet, background, shoe].filter(Boolean);
          const layers = catalog.getProfileCharacterLayersForItemIds(ids, avatarType);
          assert.deepEqual(plain(catalog.getProfileCharacterLayersForItemIds([...ids].reverse(), avatarType)), plain(layers),
            'Catalog layer order is independent of equipped-item input order');
          const rendered = preview({ avatarType, alt: 'character', layers });
          const images = renderedImages(rendered);
          env.canvases.length = 0;
          await avatar.createProfileCharacterAvatarBlob(avatarType, ids);
          assert.equal(env.canvases.length, 2);
          const [characterCanvas, outputCanvas] = env.canvases;
          for (const layer of layers) {
            if (layer.slot === 'background') continue;
            const image = images.find(image => image.props.src === layer.src);
            assert.ok(image, `Preview includes ${layer.id}`);
            const draw = characterCanvas.draws.find(draw => draw.src === layer.src);
            assert.ok(draw, `Export includes ${layer.id}`);
            const css = cssLayerMatrix(image.props.style);
            css.forEach((value,i) => near(value, draw.matrix[i], `${avatarType}/${layer.id} matrix ${i}`));
          }
          const treeSrc = layers.find(layer => layer.id === TREE).src;
          const treeIndex = characterCanvas.draws.findIndex(draw => draw.src === treeSrc);
          const baseSrc = layout.getProfileCharacterBaseImageSrc(avatarType, layers);
          const baseIndex = characterCanvas.draws.findIndex(draw => draw.src === baseSrc);
          assert.ok(treeIndex < baseIndex, 'Tree draws behind the character');
          const treeImage = images.find(image => image.props.src === treeSrc);
          assert.equal(treeImage.props.style.zIndex, -1);
          const petLayer = layers.find(layer => layer.id === pet), petLayout = layout.getProfileCharacterPetLayout(pet);
          assert.equal(characterCanvas.width,1448,'The enlarged tree is not cut by a 1086px intermediate canvas');
          assert.equal(rendered.props.style.aspectRatio,'1 / 1','Tree uses the existing wide-pet square preview frame');
          if (background) {
            const bg = layers.find(layer => layer.id === background);
            assert.equal(outputCanvas.draws[0].src, bg.src, 'Actual background remains in saved avatar');
            assert.equal(rendered.props.style.aspectRatio, '1 / 1');
          }
          const finalDraw = outputCanvas.draws.at(-1);
          assert.equal(finalDraw.canvas, characterCanvas);
          const ground=avatarType==='rootsman'?(shoe?1361:1329):(shoe==='rootswoman_shoes_02'?1303:shoe=== 'rootswoman_shoes_09'?1339:1260);
          for (const [boundedId,sourceBounds] of [[TREE,[665,728,965,1268]],...(REFRESHED_PET_BOUNDS[pet]?[[pet,REFRESHED_PET_BOUNDS[pet]]]:[])]) {
            const layer=layers.find(layer=>layer.id===boundedId),image=images.find(image=>image.props.src===layer.src);
            const draw=characterCanvas.draws.find(draw=>draw.src===layer.src),bounds=layerBoundsInCanvas(draw,sourceBounds);
            inside(bounds,characterCanvas.width,characterCanvas.height,`${boundedId} intermediate canvas`);
            near(bounds.bottom,ground,`${boundedId} opaque feet remain on the character/shoe ground`);
            const xScale=finalDraw.args[2]/characterCanvas.width,yScale=finalDraw.args[3]/characterCanvas.height;
            const outputBounds={left:finalDraw.args[0]+bounds.left*xScale,right:finalDraw.args[0]+bounds.right*xScale,
              top:finalDraw.args[1]+bounds.top*yScale,bottom:finalDraw.args[1]+bounds.bottom*yScale};
            inside(outputBounds,outputCanvas.width,outputCanvas.height,`${boundedId} final avatar`);
            for (const width of [240,320,768,1440]) {
              const screen=layerBoundsInPreview(rendered,image,width,sourceBounds);
              inside(screen,screen.width,screen.height,`${boundedId} ${width}px preview`);
              for (const edge of ['left','right','top','bottom'])
                near(screen[edge]/width,outputBounds[edge]/640,`${boundedId} actual preview/export ${edge}`);
            }
          }
          if (background === 'shared_background_15') near(finalDraw.args[0], -51.2, 'Jesus background horizontal placement');
          const petPreview = images.find(image => image.props.src === petLayer.src);
          assert.equal(petPreview.props.style.zIndex, petLayout.behindCharacter ? -1 : petLayer.zIndex);
          assert.ok(layers.find(layer => layer.id === TREE).zIndex < petLayer.zIndex,
            'Decoration catalog depth sorts before every pet, including pets behind the character');
          const petIndex = characterCanvas.draws.findIndex(draw => draw.src === petLayer.src);
          assert.ok(treeIndex < petIndex, `${pet} is drawn in front of the tree in the saved avatar`);
          const treePaintIndex = images.indexOf(treeImage), petPaintIndex = images.indexOf(petPreview);
          assert.ok(treeImage.props.style.zIndex < petPreview.props.style.zIndex
            || (treeImage.props.style.zIndex === petPreview.props.style.zIndex && treePaintIndex < petPaintIndex),
            `${pet} paints in front of the tree in the live preview, including equal-z DOM ordering`);
          const petOnlyIds = ids.filter(id => id !== TREE);
          const petOnlyPreview = preview({ avatarType, alt: 'character',
            layers:catalog.getProfileCharacterLayersForItemIds(petOnlyIds,avatarType) });
          const unchangedPetImage = renderedImages(petOnlyPreview).find(image => image.props.src === petLayer.src);
          for (const key of ['transformOrigin','transform','zIndex','objectFit','imageRendering'])
            assert.equal(petPreview.props.style[key],unchangedPetImage.props.style[key],
              `Adding the tree preserves existing pet ${key}`);
          if (background || petLayout.requiresSquareCanvas) {
            assert.deepEqual(plain(petPreview.props.style),plain(unchangedPetImage.props.style),
              'Existing square previews preserve their full pet style');
          } else {
            assert.equal(petOnlyPreview.props.style.aspectRatio,'1086 / 1448');
            assert.equal(rendered.props.style.aspectRatio,'1 / 1','Enlarged tree explicitly gains square framing without a background');
          }
          env.canvases.length = 0;
          await avatar.createProfileCharacterAvatarBlob(avatarType,petOnlyIds);
          const unchangedPetDraw = env.canvases[0].draws.find(draw => draw.src === petLayer.src);
          assert.deepEqual(plain(characterCanvas.draws[petIndex].matrix), plain(unchangedPetDraw.matrix),
            'Adding the tree preserves the existing pet export transform');
          const petOnlyOutput=env.canvases[1],petOnlyFinalDraw=petOnlyOutput.draws.at(-1);
          near(finalDraw.args[0],petOnlyFinalDraw.args[0],'Adding the tree preserves the saved character horizontal position');
          near(finalDraw.args[1],petOnlyFinalDraw.args[1],'Adding the tree preserves the saved character vertical position');
          near(finalDraw.args[2]/characterCanvas.width,petOnlyFinalDraw.args[2]/env.canvases[0].width,
            'Adding drawable space does not resize the existing character or pet in saved avatars');
          renderCases++;
        }
      }
    }
  });
  await test('all five pet versions refresh saved avatars while the tree and older pets stay stable', () => {
    for (const avatarType of ['rootsman','rootswoman']) {
      const treeVersion = layout.getProfileCharacterLayerLayout({ id: TREE, slot: 'decoration' }).version;
      assert.equal(treeVersion,'20261212_tree_v3','The approved tree B layout is unchanged');
      for (const pet of Object.keys(REFRESHED_PET_BOUNDS)) {
        const base=avatar.getProfileCharacterAvatarSignature(avatarType,[pet]);
        assert.equal(base,`20260722_v1:20261213_donki_chichi_v1:${avatarType}:${pet}`);
        const combined=avatar.getProfileCharacterAvatarSignature(avatarType,[pet,TREE]);
        assert.ok(combined.includes(treeVersion));
        assert.equal(combined,avatar.getProfileCharacterAvatarSignature(avatarType,[TREE,pet]));
        assert.notEqual(combined,base);
      }
      for (let i=1;i<=9;i++) {
        const unchangedPet=`shared_pet_${String(i).padStart(2,'0')}`;
        const version=i===5||i===6?'20260911_v3':'20260808_v1';
        assert.equal(avatar.getProfileCharacterAvatarSignature(avatarType,[unchangedPet]),
          `20260722_v1:${version}:${avatarType}:${unchangedPet}`);
      }
    }
  });
  await test('actual owned-item toggle keeps pet while enabling or disabling the tree and switches pets independently', async () => {
    let rows = [owned(TREE, false),owned('shared_pet_10'),owned('shared_pet_11',false)];
    const requests = [], notices = [];
    const c = modalContext({ togglingItemId: null, restoringCharacterState: false,
      adventToggleRef: { current: null }, restoringDefaultHairRef: { current: false },
      inventoryRevision: { current: 0 }, ownedItemsRef: { current: rows },
      peaceArkStageNumber: 1, text: { toggleFailed: 'failed' },
      setTogglingItemId(value) { c.togglingItemId = value; }, setOwnedItemsLoadFailed() {},
      setLoadingOwned(value) { c.loadingOwned = value; }, setOwnedItemsLoaded(value) { c.ownedItemsLoaded = value; },
      setOwnedItems(value) { c.ownedItems = value; }, onOwnedItemsChange() {},
      setNotice(value) { notices.push(value); },
      setOwnedCharacterPreviewItemIds(update) { c.previewIds = update(c.previewIds); },
      previewIds: { pet: 'shared_pet_11', decoration: TREE },
    });
    const client = { auth: {
      async getSession() { return { data: { session: { user: { id: 'owner' } } }, error: null }; },
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
    }, async rpc(name, args) {
      requests.push({ name, args: plain(args) });
      const target = rows.find(row => row.itemId === args.p_item_key);
      if (!target) return { data: { updated:false, reason:'not_owned' }, error:null };
      const item = catalog.getHeartShopCatalogItem(target.itemId);
      // Fixture mirrors server slot isolation; the actual handlers and RPC
      // selection are executed here. PostgreSQL is validated separately.
      rows = rows.map(row => {
        if (row === target) return { ...row, isEnabled: args.p_enabled };
        const other = catalog.getHeartShopCatalogItem(row.itemId);
        return args.p_enabled && other.slot === item.slot && other.avatarType === item.avatarType
          ? { ...row, isEnabled: false } : row;
      });
      return { data:{ updated:true, item_key:target.itemId, is_enabled:args.p_enabled }, error:null };
    }, from(table) {
      assert.equal(table, 'heart_shop_purchases');
      return { select() { return this; }, async order() {
        return { data: rows.map(row => ({ item_key:row.itemId, price_paid:row.pricePaid,
          is_enabled:row.isEnabled, purchased_at:row.purchasedAt })), error:null };
      } };
    } };
    c.createClient = () => client;
    for (const name of ['publishOwnedItems','reloadOwnedItems','toggleOwnedItem']) vm.runInContext(actualFunction(name),c);
    const enabled = id => c.ownedItemsRef.current.find(row => row.itemId === id).isEnabled;
    await c.toggleOwnedItem(c.ownedItemsRef.current.find(row => row.itemId === TREE));
    assert.equal(enabled(TREE),true); assert.equal(enabled('shared_pet_10'),true);
    assert.ok(!('decoration' in c.previewIds)); assert.ok('pet' in c.previewIds);
    await c.toggleOwnedItem(c.ownedItemsRef.current.find(row => row.itemId === TREE));
    assert.equal(enabled(TREE),false); assert.equal(enabled('shared_pet_10'),true);
    await c.toggleOwnedItem(c.ownedItemsRef.current.find(row => row.itemId === TREE));
    await c.toggleOwnedItem(c.ownedItemsRef.current.find(row => row.itemId === 'shared_pet_11'));
    assert.equal(enabled(TREE),true); assert.equal(enabled('shared_pet_10'),false); assert.equal(enabled('shared_pet_11'),true);
    assert.equal(requests[0].name,'advent_2026_set_owned_item_enabled');
    assert.equal(requests.at(-1).name,'set_heart_shop_item_enabled');
    assert.equal(notices.length,0);
  });

  await test('late opening reads cannot replace a confirmed outfit or block a read-only retry', async () => {
    for (const lateError of [false, true]) {
      const callbacks = [], ready = [], loading = [], errors = [];
      let finishOpening;
      const c = modalContext({
        inventoryRevision: { current: 0 }, ownedItemsRef: { current: [] },
        console: { warn() {} }, text: { shopUnavailable: 'unavailable' },
        setOwnedItems(value) { c.items = value; }, setOwnedItemsLoadFailed(v) { errors.push(v); },
        setLoadingOwned(v) { loading.push(v); }, setOwnedItemsLoaded(v) { ready.push(v); },
        setNotice() { assert.fail('superseded read displayed a notice'); },
        onOwnedItemsChange(value) { callbacks.push(value.map(x => x.itemId)); },
      });
      for (const name of ['publishOwnedItems', 'reloadOwnedItems']) vm.runInContext(actualFunction(name), c);
      const client = order => ({ from() { return { select() { return { order }; } }; } });
      const rows = key => ({ data: [{ item_key: key, is_enabled: true, price_paid: 0 }], error: null });
      const late = c.reloadOwnedItems(client(() => new Promise(resolve => { finishOpening = resolve; })), { cancelled: false });
      const fresh = client(async () => rows('shared_background_01'));
      await c.reloadOwnedItems(fresh);
      assert.deepEqual(ready, [true]); assert.deepEqual(loading, [false]);
      finishOpening(lateError ? { error: Error('old network failure') } : rows('shared_background_02'));
      await late;
      assert.deepEqual(plain(callbacks), [['shared_background_01']]);
      assert.equal(c.items[0].itemId, 'shared_background_01');
      assert.deepEqual(errors, [false]); assert.deepEqual(ready, [true]); assert.deepEqual(loading, [false]);
      await c.reloadOwnedItems(client(async () => ({ error: Error('current failure') })));
      assert.equal(errors.at(-1), true); assert.equal(callbacks.length, 1);
      await c.reloadOwnedItems(fresh, { cancelled: false });
      assert.equal(errors.at(-1), false); assert.equal(callbacks.length, 2);
    }
  });
  await test('owned-item navigation targets the correct row and category without equipping it', () => {
    const c = modalContext({
      setActiveOwnedSection(value) { c.section = value; },
      setActiveOwnedCharacterCategory(value) { c.category = value; },
      setOwnedTargetId(value) { c.target = value; },
      changeActiveTab(value) { c.tab = value; },
    });
    for (const name of ['getOwnedCharacterCategory', 'showOwnedItem']) vm.runInContext(actualFunction(name), c);
    for (const item of catalog.HEART_SHOP_CATALOG) {
      c.category = null;
      c.showOwnedItem(item);
      assert.equal(c.tab, 'owned'); assert.equal(c.target, item.id); assert.equal(c.section, item.category);
      if (item.category === 'map') { assert.equal(c.category, null); continue; }
      assert.ok(c.isOwnedCharacterItemInCategory(item, c.category), item.id);
      if (item.slot === 'decoration') assert.equal(c.category, 'decorations');
      if (item.slot === 'headset') assert.equal(c.category, 'accessories');
      if (item.slot === 'background') assert.equal(c.category, 'backgrounds');
      if (item.slot === 'pet') assert.equal(c.category, 'pets');
    }
  });

  for (const failure of failed) console.error(`FAIL ${failure.name}\n${failure.error.stack}`);
  if (failed.length) process.exitCode = 1;
  else console.log(`PASS Profile tree decoration: ${passed.length} groups; ${renderCases} actual preview/export cases; tree and pet equipment, five languages and avatar cache.\nDOM/image/Supabase test doubles; no network or production database writes.`);
}
run().catch(error => { console.error(error); process.exitCode = 1; });
