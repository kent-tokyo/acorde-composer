const query = new URLSearchParams(location.search);
const lang = ['en', 'ja', 'zh'].includes(query.get('lang')) ? query.get('lang') : 'en';
document.documentElement.lang = lang;
document.title = { en: 'Acorde Playground', ja: 'Acorde Playground 編曲デモ', zh: 'Acorde Playground 编曲演示' }[lang];
const frameQuery = new URLSearchParams({ lang });
if (['four-four', 'waltz', 'swing', 'harmony'].includes(query.get('sample'))) frameQuery.set('sample', query.get('sample'));
for (const name of ['preset', 'voice']) if (query.has(name)) frameQuery.set(name, query.get(name));
document.getElementById('playground-frame').src = `../app/playground/index.html?${frameQuery}`;
