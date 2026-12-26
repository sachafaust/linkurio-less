export default {
  name: 'time', label: 'Time dial', icon: 'Refresh', line: 'Turn a ring to see the graph as it was before.',
  how: { controller: '', hand: '', mouse: '' },
  start(kit) { return { bar: () => ({ text: 'Time dial' }) }; },
};
