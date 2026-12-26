export default {
  name: 'zip', label: 'Zip line', icon: 'ArrowExpandAll', line: 'Make the graph as large as a city and ride the links.', loose: true,
  how: { controller: '', hand: '', mouse: '' },
  start(kit) { return { bar: () => ({ text: 'Zip line' }) }; },
};
