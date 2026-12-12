/* Native fighter extensions for the DBS match and campaign cartridges. */
(() => {
  const data = {"fighters":[{"id":10,"art":"golden-frieza","name":"Frieza","form":"Golden Frieza","card":"Golden Frieza","family":[5,7],"move":"DEATH BALL"},{"id":11,"art":"hit","name":"Hit","form":"Universe 6","card":"Hit","family":[5,7],"move":"FLASH FIST CRUSH"},{"id":12,"art":"rose","name":"Goku Black","form":"Super Saiyan Ros\u00e9","card":"Goku Black","family":[1,0],"move":"BLACK KAMEHAMEHA"},{"id":13,"art":"broly","name":"Broly","form":"Full Power","card":"Broly","family":[5,7],"move":"GIGANTIC METEOR"},{"id":14,"art":"moro","name":"Moro","form":"Planet-Eater","card":"Moro","family":[5,7],"move":"ENERGY BURST"},{"id":15,"art":"black-frieza","name":"Frieza","form":"Black Frieza","card":"Black Frieza","family":[5,7],"move":"DEATH BALL"},{"id":16,"art":"ego","name":"Vegeta","form":"Ultra Ego","card":"Vegeta Ego","family":[1,0],"move":"DESTRUCTION"},{"id":17,"art":"beast","name":"Gohan","form":"Beast","card":"Gohan Beast","family":[1,0],"move":"SPECIAL BEAM CANNON"},{"id":18,"art":"ssb","name":"Goku","form":"Super Saiyan Blue","card":"Goku Blue","family":[1,0],"move":"GOD KAMEHAMEHA"},{"id":19,"art":"granolah","name":"Granolah","form":"Cerealian Survivor","card":"Granolah","family":[5,7],"move":"PRECISION SHOT"},{"id":20,"art":"trunks","name":"Trunks","form":"Future Trunks","card":"Future Trunks","family":[1,0],"move":"BURNING ATTACK"}],"chunks":{"0:0":[9502,69329],"1:1":[78831,26514],"2:2":[105345,81595],"5:5":[186940,27715],"7:7":[214655,34370],"10:5":[249025,53382],"10:7":[302407,53397],"11:5":[355804,61834],"11:7":[417638,61834],"12:1":[479472,115328],"12:0":[594800,115328],"13:5":[710128,89970],"13:7":[800098,89970],"14:5":[890068,75319],"14:7":[965387,75319],"15:5":[1040706,51967],"15:7":[1092673,51982],"16:1":[1144655,57412],"16:0":[1202067,57412],"17:1":[1259479,83056],"17:0":[1342535,83062],"18:1":[1425597,115308],"18:0":[1540905,115308],"19:5":[1656213,51790],"19:7":[1708003,51790],"20:1":[1759793,60082],"20:0":[1819875,60082]},"common":[0,9502],"sha":"356a22e3eb904ca06e2a551e4070d9cb4561e176e7f8f3b8b9f567b74c9b5f2b"};
  const profiles = new Map(data.fighters.map(fighter => [fighter.id,fighter]));
  const nativeIds = new Set([0,1,2,5,7]);
  const unique = values => [...new Set(values)];
  let packPromise;
  const source = document.currentScript?.src || location.href;
  function getPack() {
    if (!packPromise) {
      packPromise = (async () => {
        const path = 'assets/fighters.pack';
        let url = window.duelAsset?.(path) || new URL(path,source).href;
        if (/^https?:/.test(url)) {
          const pinned = new URL(url);
          pinned.searchParams.set('art',data.sha.slice(0,16));
          url = pinned.href;
        }
        const response = await fetch(url);
        if (!response.ok) throw Error('Could not load the fighters.');
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (window.crypto?.subtle) {
          const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
          const hex = Array.from(hash,b => b.toString(16).padStart(2,'0')).join('');
          if (hex !== data.sha) throw Error('Could not verify the fighter artwork.');
        }
        return bytes;
      })().catch(error => { packPromise = null; throw error; });
    }
    return packPromise;
  }
  function resolve(publicTeam) {
    if (publicTeam.length !== 2) throw Error('Choose two fighters.');
    const present = new Set(publicTeam.filter(id => nativeIds.has(id)));
    const extras = new Map();
    for (const id of unique(publicTeam).sort((a,b) => a-b)) {
      if (nativeIds.has(id)) continue;
      const slot = profiles.get(id)?.family.find(value => !present.has(value));
      if (slot === undefined) throw Error('Unknown fighter combination.');
      present.add(slot);
      extras.set(id,slot);
    }
    const keys = [...new Set(publicTeam)].sort((a,b) => a-b).filter(id => nativeIds.has(id) && data.chunks[id+':'+id])
      .map(id => id+':'+id);
    keys.push(...[...extras].map(([id,slot]) => id+':'+slot));
    return {team:publicTeam.map(id => extras.get(id) ?? id), keys, key:keys.join(';')};
  }
  async function apply(rom,resolved) {
    if (!resolved.keys.length) return rom;
    const source = await getPack();
    const view = new DataView(source.buffer,source.byteOffset,source.byteLength);
    const output = new Uint8Array(0x400000);
    output.set(rom);
    // Expand the size field to 32Mbit; the existing fast LoROM map remains valid.
    output[0x7fd7] = 12;
    for (const [offset,length] of [data.common,...resolved.keys.map(key => data.chunks[key])]) {
      const end=offset+length;
      if (end>source.length) throw Error('Incomplete fighter data.');
      for (let cursor=offset;cursor<end;) {
        if (cursor+6>end) throw Error('Incomplete fighter record.');
        const target=view.getUint32(cursor,true), size=view.getUint16(cursor+4,true);
        cursor+=6;
        if (target+size>output.length || cursor+size>end) throw Error('Invalid fighter record.');
        output.set(source.subarray(cursor,cursor+size),target);
        cursor+=size;
      }
    }
    output.set([255,255,0,0],0x7fdc);
    let sum=0;
    for(let i=0;i<output.length;i++) sum+=output[i];
    const head=new DataView(output.buffer);
    head.setUint16(0x7fdc,(sum&65535)^65535,true);
    head.setUint16(0x7fde,sum&65535,true);
    return output;
  }
  window.DuelRoster = {fighters:data.fighters,revision:data.sha.slice(0,16),resolve,apply,prepare:getPack};
})();
