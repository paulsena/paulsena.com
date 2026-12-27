# paulsena.com

My personal site and résumé. Plain HTML, CSS and JavaScript with no build step, served by GitHub Pages from `master`.

The background is Conway's Game of Life coupled to a toy bubble chamber. Collisions throw out charged particles, a magnetic field curls them, and where one stops it seeds a Life pattern. The name in the header is made of Life cells, so `./evolve` can hand it to Conway's rules. Press `/` for a shell.

| Path | What it is |
|---|---|
| `index.html` | All the content |
| `css/site.css` | Styles for both themes, and the print layout used for the PDF |
| `js/field.js` | The Life and particle simulation |
| `js/shell.js` | Status bar, shell and photo albums |
| `tools/photos.mjs` | Builds the photo timeline from shared Google Photos albums |
| `tools/render.mjs` | Regenerates the PDF résumé and `img/og.png` from the page |
| `lmkytfy/` | An old joke, left alone |

To preview, run `python3 -m http.server 8123` and open http://127.0.0.1:8123. After changing the work history, run `tools/render.mjs` so the PDF matches.

Fonts are [Departure Mono](https://departuremono.com) and [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk), both under the SIL Open Font License.
