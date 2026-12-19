import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { products, photosFor, productIndex, productPath } from '../public/catalog.js';

test('every display link leads to its own product, unknown items fall back to the lotus', async () => {
  const paths = products.map(productPath);
  assert.equal(new Set(paths).size, 5);
  for (const [i, path] of paths.entries()) {
    assert.equal(productIndex(new URL(path, 'https://site.test').search), i);
  }
  for (const search of ['', '?item=../admin', '?item=toString', '?item=']) {
    assert.equal(products[productIndex(search)].id, 'lotus');
  }
  for (const page of ['index', 'tangmen-ultimate', 'firelotus']) {
    const html = await readFile('public/' + page + '.html', 'utf8');
    const area = page === 'firelotus' ? html.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)
      : html.match(/<section id="launch"[^>]*>([\s\S]*?)<\/section>/);
    assert.ok(area, page);
    assert.deepEqual([...area[1].matchAll(/href="(\/firelotus[^"]*)"/g)].map(link => link[1]), paths);
  }
});

test('product photos have local, compact variants and matching detail targets', async () => {
  const page = await readFile('public/firelotus.html', 'utf8');
  const targets = page.match(/class="point"/g).length;
  for (const product of products) {
    const photos = photosFor(product);
    assert.equal(photos[0][0], product.id);
    assert.equal(photos.at(-1)[0], product.id + '-detail');
    assert.equal(product.points.length, targets);
    for (const [x, y, name] of product.points) {
      assert.ok(x > 0 && x < 100 && y > 0 && y < 100 && name);
    }
    for (const [file, , alt] of photos) {
      assert.ok(alt);
      const variants = file.endsWith('-detail') ? ['', '-small'] : ['', '-small', '-thumb'];
      let previous = Infinity;
      for (const size of variants) {
        const image = await readFile('public/products/' + file + size + '.webp');
        assert.equal(image.toString('ascii', 8, 12), 'WEBP');
        assert.ok(image.byteLength < previous, file + size);
        previous = image.byteLength;
      }
    }
  }
});
