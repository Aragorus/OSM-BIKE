import registry from './data/continents.json' with {type:'json'};

export const continents = new Map(registry.continents.map(continent => [continent.id, continent]));

export function populateContinents(select, ids = continents.keys()) {
  const selected = select.value;
  select.replaceChildren(...Array.from(ids, id => new Option(continents.get(id).name, String(id))));
  if ([...select.options].some(option => option.value === selected)) select.value = selected;
}
