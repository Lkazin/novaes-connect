const iconPaths = {
  travel: '<path d="M3 9l2-2 8 1 5-5c2-2 5 1 3 3l-5 5 1 8-2 2-3-7-5 4v3l-1 1-4-4 1-1h3l4-5Z"/>',
  pets: '<ellipse cx="9" cy="5" rx="1.8" ry="2.5"/><ellipse cx="15" cy="5" rx="1.8" ry="2.5"/><ellipse cx="4" cy="10" rx="1.7" ry="2.2"/><ellipse cx="20" cy="10" rx="1.7" ry="2.2"/><path d="M8 13q4-6 8 0l2 3c2 4-1 6-4 5q-2-1-4 0c-3 1-6-1-4-5Z"/>',
  car: '<path d="M4 10l2-5q.4-1 2-1h8q1.6 0 2 1l2 5M3 17v3h3v-3m12 0v3h3v-3M6 14h2m8 0h2"/><rect x="2" y="10" width="20" height="7" rx="2"/>',
  fashion: '<path d="M9 3a3 3 0 0 0 6 0l4 1.5 3.5 5-4 2.5-1.5-2v11H7V10l-1.5 2-4-2.5 3.5-5Z"/>',
  education: '<path d="M2 9l10-5 10 5-10 5ZM6 11v6q6 5 12 0v-6m4-2v7"/>',
  leisure: '<path d="M4 5h16q2 0 2 2v2a3 3 0 0 0 0 6v2q0 2-2 2H4q-2 0-2-2v-2a3 3 0 0 0 0-6V7q0-2 2-2ZM15 5v2m0 4v2m0 4v2"/>',
  market: '<path d="M2 3h3l2.6 12q.3 1 1.4 1h10M6 7h16l-2 6H8"/><circle cx="9" cy="20" r="1.2"/><circle cx="18" cy="20" r="1.2"/>',
  homegoods: '<path d="M4 10V7q0-3 3-3h10q3 0 3 3v3M2 12a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v4q0 2-2 2H4q-2 0-2-2ZM5 18v2m14-2v2"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  home: '<path d="M3 10 12 2.7 21 10v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
  search: '<circle cx="10.4" cy="10.4" r="7.4"/><path d="m16 16 5 5"/>',
  gift: '<path d="M2 8h20v4H2zM4 12v9h16v-9M12 8v13M12 8C12-1 2 2 6 7q1 1 6 1C12-1 22 2 18 7q-1 1-6 1Z"/>',
  user: '<circle cx="12" cy="7" r="4.4"/><path d="M4 21q0-7 8-7t8 7Z"/>',
  pin: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12 23S3 14 3 9.6a9 9 0 0 1 18 0C21 14 12 23 12 23ZM12 6a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  heart: '<path d="M12 21C8 17 2 13 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 5-6 9-10 13Z"/>',
  food: '<path d="M3 2v6q0 3 3.5 3T10 8V2M6.5 2v19.5M20 21.5V4c0-5-5-1-5 5v4h5"/>',
  health: '<path d="M12 21C8 17 2 13 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 5-6 9-10 13ZM6 11h3l1.6-3 2.5 6 1.6-3H18"/>',
  beauty: '<path d="M12 20Q4 12 12 3q8 9 0 17ZM9 9 3 7q0 13 9 13 9 0 9-13l-6 2M4 14l-3-1q3 7 11 7t11-7l-3 1"/>',
  gym: '<rect x="2.8" y="8" width="3" height="8" rx="1"/><rect x="5.8" y="5" width="3" height="14" rx="1"/><rect x="15.2" y="5" width="3" height="14" rx="1"/><rect x="18.2" y="8" width="3" height="8" rx="1"/><path d="M1 12h1.8m6 0h6.4m6 0H23"/>',
  bag: '<g stroke-width="1.05"><path d="M5 8h12a1 1 0 0 1 1 1l1.4 11a1.7 1.7 0 0 1-1.7 2H4.3a1.7 1.7 0 0 1-1.7-2L4 9a1 1 0 0 1 1-1ZM7.4 9.5V6.7a3.6 3.6 0 0 1 7.2 0v2.8M17 3l.3-2M19 4l1.8-1.8M20 6l2.5-.3M9 18l4-6"/><circle cx="8.5" cy="13" r="1.25"/><circle cx="13.5" cy="17" r="1.25"/></g>',
  tag: '<g stroke-width="1.35"><path d="M2.5 12 12 2.5Q12.5 2 14 2h5a3 3 0 0 1 3 3v6q0 1-.8 1.8l-9 9a2 2 0 0 1-2.8 0l-6.9-7a2 2 0 0 1 0-2.8ZM10 16l3.5-7"/><circle cx="18.3" cy="5.7" r=".85"/><circle cx="9.1" cy="10.9" r="1.2"/><circle cx="14.2" cy="14.2" r="1.2"/></g>',
  users: '<circle cx="9" cy="7.5" r="4"/><path d="M2 20q0-6 7-6t7 6ZM15 4a3.8 3.8 0 0 1 0 7m2 3q5 1 5 6h-3"/>'
};

function icon(name) {
  if (!Object.hasOwn(iconPaths, name)) return '';
  return `<svg class="icon icon-${name}" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${iconPaths[name]}</svg>`;
}
Object.assign(iconPaths,{
  qr:'<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4v4h-3M14 19v2M21 14v.1"/>',
  bell:'<path d="M5 10a7 7 0 1 1 14 0v4l2 4H3l2-4zM10 21h4"/>',
  wallet:'<path d="M20 10V6H4a2 2 0 0 1 2-2l11-2v4M4 6v13q0 2 2 2h14v-5M22 10h-6a3 3 0 0 0 0 6h6zM16 13h.1"/>'
})
Object.assign(iconPaths,{
  pizza:'<path d="M3 3l18 7a19 19 0 0 1-11 11L3 3Zm5.7 14.5a16 16 0 0 0 9-9"/><circle cx="10" cy="10" r="1.5"/><path d="M13 13h.1"/>',
  burger:'<path d="M3 10a9 7 0 0 1 18 0H3Zm0 7h18v1q0 3-4 3H7q-4 0-4-3zM2 14l5-1 4 2 5-2 6 1M9 7h.1m5-1h.1"/>',
  ice:'<path d="M7 12l5 10 5-10M6 8a6 6 0 0 1 12 0c4 0 3 5-1 4H7C3 13 2 8 6 8Z"/>',
  bowl:'<path d="M2 11h20a10 10 0 0 1-20 0Zm7 10h6M5 10a4 4 0 1 1 8 0m-1-3q4-3 6 3m-3-4 4-4"/>',
  cut:'<circle cx="6" cy="6" r="3.5"/><circle cx="6" cy="18" r="3.5"/><path d="M9 8l12 12M9 16 21 4"/>',
  coffee:'<path d="M3 9h14v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zm14 1h2a3 3 0 0 1 0 6h-2M6 3v2m4-2v2m4-2v2"/>',
  bread:'<path d="M6 11a4 4 0 0 1 0-8h12a4 4 0 0 1 0 8v10H6zM10 6v2m4-2v2"/>',
  screen:'<rect x="2" y="3" width="20" height="14" rx="3"/><path d="M12 17v4m-5 0h10"/>',
  shield:'<path d="M12 2 4 5v6c0 5.25 3.4 9.74 8 11 4.6-1.26 8-5.75 8-11V5l-8-3Z"/><path d="m9 12 2 2 4-4"/>'
})
