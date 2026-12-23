module.exports = ({ z, read, settings, get }) => {
  const routes = settings.LARAVEL_ROUTES;
  read('laravel_get', 'Read JSON from a configured Laravel API endpoint', {
    route: z.enum(Object.keys(routes))
  }, ({ route }) => get(settings.LARAVEL_URL + routes[route], settings.LARAVEL_TOKEN));
};