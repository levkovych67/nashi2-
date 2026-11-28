// Збагачення профілів: порожні поля для всіх фікстур і демо-збагачення одного музиканта.
// Повторне застосування до вже збагаченого профілю дає той самий результат.
export function withEnrichment(profile, demo) {
  const base = {...profile,biography:null,projects:[],products:[],materials:{...profile.materials,music:[]}};
  if (!demo || demo.slug !== profile.slug) return base;
  return {
    ...base,
    images:[...profile.images.filter(image => !demo.images.some(extra => extra.url === image.url)),...demo.images],
    biography:demo.biography,
    projects:demo.projects,
    products:demo.products,
    materials:{...base.materials,videos:demo.videos,music:demo.music}
  };
}
