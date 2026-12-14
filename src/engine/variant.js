// The one door a build variant enters this shell through (issue #8 item 2, the
// v12 form of the v8 decision 2C). The gated OHV units exist in the renderer
// and the laws read them through main.js setVariant, but until now the page
// address could not ask for a build: the screenshot gate needs `/?variant=ohv`
// to put the variant's iron in front of the camera, and a reader deserves the
// same door. Two ways in, one authority behind both:
//
//   variantFromSearch - what the page address asks for, and what this tree answers
//   variantEntry      - the published row SPEC.variants holds for that id
//
// An unpublished id is answered with the default build plus `rejected` naming
// what was asked for: a silent fallback is how a mistyped address ends up
// looking like the build the reader wanted.
import { SPEC } from './spec.js';

/** The query parameter the address read answers. Published so the harness and
 * a reader name the same word. */
export const VARIANT_PARAM = 'variant';

/** The published row for an id; throws naming the published list. */
export function variantEntry(id) {
  if (!Object.prototype.hasOwnProperty.call(SPEC.variants, id)) {
    throw new Error(`variant.js: unknown engine variant "${id}" - SPEC.variants publishes ${Object.keys(SPEC.variants).join(', ')}`);
  }
  return SPEC.variants[id];
}

/**
 * What the page address asks for. No parameter answers with the build this
 * tree draws by default; a mistyped one answers with the same build plus the
 * rejected word.
 *
 * @param {string} search location.search, or any '?a=b' string
 * @returns {{id: string, source: 'url' | 'default', rejected: string | null}}
 */
export function variantFromSearch(search = '') {
  const asked = new URLSearchParams(search).get(VARIANT_PARAM);
  if (asked === null) return { id: SPEC.variants.dohc.id, source: 'default', rejected: null };
  if (Object.prototype.hasOwnProperty.call(SPEC.variants, asked)) {
    return { id: asked, source: 'url', rejected: null };
  }
  return { id: SPEC.variants.dohc.id, source: 'default', rejected: asked };
}
