import spec from '../../../docs/FridgeChef-v1.3.openapi.json'

export const recommendation = spec.paths['/api/scan'].post.responses['200']
  .content['application/json'].examples.success.value
