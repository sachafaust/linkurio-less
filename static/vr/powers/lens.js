export default {
  name: 'lens', label: 'Director’s frame', icon: 'Eye', line: 'Look at another layer through a frame between your hands.',
  how: { controller: '', hand: '', mouse: '' },
  start(kit) { return { bar: () => ({ text: 'Director’s frame' }) }; },
};
