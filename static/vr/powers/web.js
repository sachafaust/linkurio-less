export default {
  name: 'web', label: 'Web shooter', icon: 'GraphOutline', line: 'Shoot a thread at two nodes and pull their route to you.',
  how: { controller: '', hand: '', mouse: '' },
  start(kit) { return { bar: () => ({ text: 'Web shooter' }) }; },
};
