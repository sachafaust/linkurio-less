export default {
  name: 'globe', label: 'Snow globe', icon: 'Earth', line: 'Hold the whole graph in your hands, or step inside it.', loose: true,
  how: { controller: '', hand: '', mouse: '' },
  start(kit) { return { bar: () => ({ text: 'Snow globe' }) }; },
};
