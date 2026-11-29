export function syntheticAtlas() {
  return {sourceVersion:'synthetic-v1',figures:[{id:'example-figure',name:'Example Author'}],
    sources:[{id:'example-source',author:'Example Author',edition:'Synthetic edition 1',
      attribution:'personal',sourceType:'individual_primary',accessStatus:'opened'}],
    cases:[{id:'example-case',figureId:'example-figure',propositions:[
      {id:'example-proposition',sourceId:'example-source',locator:'Section 1',
       text:'A synthetic teaching.',evidenceKind:'explicit'}]}]};
}
