import { PACKAGE_FLAG as MOD, projectSceneAsset, wallLayout } from './scene-package.js';
import { readSurfaceNavigation } from './surface-navigation.js';
import hall from './data/sophia.json' with {type:'json'};

// Local authoring coordinates from city/sanctuary.py and landmarks/sanctuary.mjs.
// Keep the immutable map downloads intact. Transform verified Scene data before
// creation, including the native wall baselines that the GLB binding checks.
export const SOPHIA_STAIRS=[9,55].map(x=>({id:'sophia-stair-'+x,x,z:68,run:6,steps:24,lower:'nave',upper:'gallery'}));
const dims=s=>({sceneX:0,sceneY:0,sceneWidth:s.width,sceneHeight:s.height});
const check=ok=>{if(!ok)throw Error('大殿版本、楼梯、墙线或场景状态不匹配，已停止楼梯升级。');};
export function prepareSophiaStairs(scene){
  const {scenePackage:pkg,surfaceNavigation:nav}=scene.flags[MOD];
  check(pkg.id==='sophia-nave'&&pkg.sha256===hall.sha256&&scene.padding===0&&scene.grid.size===50
    &&scene.grid.type===1&&scene.grid.distance===5&&scene.width===3200&&scene.height===4000&&nav.enabled&&nav.version===2
    &&projectSceneAsset(scene,dims(scene),true).asset);
  check(nav.links.length===2&&!nav.stairs);
  const updates=[];
  for(const [i,d] of SOPHIA_STAIRS.entries()){
    const link=nav.links.find(l=>l.id===d.id);
    check(link?.kind==='stairs'&&link.bidirectional&&link.from.levelId===d.lower&&link.to.levelId===d.upper
      &&link.from.cell.join()===[d.x-1,67].join()&&link.to.cell.join()===[d.x,67].join());
    const id=['bay-128','bay-132'][i],x=d.x*50;
    const wall=scene.walls.find(w=>w.flags?.[MOD]?.layout?.id===id);
    const expected=pkg.walls.find(w=>w.id===id);
    check(expected&&wall&&!wall.door&&wall.move===20&&wall.sight===20&&wall.sound===20&&wall.light===20
      &&wall.dir===0&&wall.flags['wall-height']?.bottom===0&&Math.abs(wall.flags['wall-height']?.top-90)<1e-5
      &&wall.flags[MOD].layout.packageId===pkg.id&&wall.c.join()===[x-100,3400,x+100,3400].join()
      &&wall.flags[MOD].layout.baseline.c.join()===wall.c.join());
    // Move the obsolete barrier across both mouths to the actual newel.
    // Stop at the landing, leaving the two-cell return open.
    wall.c=[x,3400,x,3700];
    wall.flags[MOD].layout.baseline=wallLayout(wall);
    expected.c=[...wall.c];
    updates.push({_id:wall._id,c:wall.c,[`flags.${MOD}.layout.baseline.c`]:wall.c});
  }
  nav.links=[];
  nav.stairs=structuredClone(SOPHIA_STAIRS);
  check(readSurfaceNavigation(scene,dims(scene)).stairs.every(d=>d.low===0&&d.high===45)
    &&projectSceneAsset(scene,dims(scene),true).asset);
  return updates;
}

// Explicit, one-off GM operation. No writes on startup or on player movement.
export async function upgradeSophiaStairs(game,scene){
  const authorize=()=>check(game.ready&&game.socket?.connected&&game.user?.isGM&&scene
    &&game.scenes.get(scene.id)===scene&&scene.canUserModify(game.user,'update')
    &&![...game.combats].some(c=>(c.scene?.id??c.scene)===scene.id)
    &&!scene.flags[MOD]?.layeredFloors&&!scene.flags[MOD]?.elevatedCombat
    &&![...scene.tokens].some(t=>t.movement?.state==='pending'||t.y+t.height*50>3400&&
      SOPHIA_STAIRS.some(d=>t.x<(d.x+2)*50&&t.x+t.width*50>(d.x-2)*50)));
  authorize();
  const before=scene.toObject(),next=structuredClone(before),updates=prepareSophiaStairs(next);
  const source=JSON.stringify(before);
  await foundry.utils.saveDataToFile(source,'application/json','sophia-before-stairs-'+Date.now()+'.json');
  authorize();
  check(JSON.stringify(scene.toObject())===source&&updates.every(w=>w._id));
  const flag=next.flags[MOD];
  const unchanged=()=>JSON.stringify(scene.flags[MOD])===JSON.stringify(before.flags[MOD]);
  const liveWalls=()=>updates.map(u=>scene.walls.get(u._id));
  const applied=(w,i)=>w?.c?.join()===updates[i].c.join()
    &&w.flags?.[MOD]?.layout?.baseline?.c?.join()===w.c.join();
  try{
    await scene.updateEmbeddedDocuments('Wall',updates);
    authorize();
    check(unchanged()&&liveWalls().every(applied));
    await scene.update({[`flags.${MOD}.scenePackage.walls`]:flag.scenePackage.walls,
      [`flags.${MOD}.surfaceNavigation.links`]:[],[`flags.${MOD}.surfaceNavigation.stairs`]:flag.surfaceNavigation.stairs});
  }catch(error){
    // Only undo our exact wall edits when the scene still has its old
    // navigation. Never overwrite edits made by a different GM.
    if(game.socket?.connected&&game.user?.isGM&&scene.canUserModify(game.user,'update')&&unchanged()){
      const restore=liveWalls().flatMap((w,i)=>{
        if(!applied(w,i))return [];
        const original=before.walls.find(row=>row._id===updates[i]._id);
        return [{_id:original._id,c:original.c,[`flags.${MOD}.layout.baseline.c`]:original.c}];
      });
      if(restore.length)await scene.updateEmbeddedDocuments('Wall',restore);
    }
    throw error;
  }
  check(projectSceneAsset(scene,dims(scene),true).asset&&readSurfaceNavigation(scene,dims(scene)).stairs?.length===2);
  return scene;
}
