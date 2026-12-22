"""Web derlemesini tek klasörlük, göreli yollu bir önizlemeye çevirir.

Kullanım:
  npx expo export --platform web --output-dir BUILD
  python3 scripts/build-preview.py BUILD OUT

Expo web çıktısı mutlak yollar (/_expo/..., /assets/...) kullanır; alt klasörde
ya da statik barındırmada açılabilmesi için hepsi göreli ve düz hale getirilir:
  OUT/index.html, OUT/js/app.js, OUT/assets/<dosya>
"""
import os
import re
import shutil
import sys

build, out = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(out, 'js'), exist_ok=True)
os.makedirs(os.path.join(out, 'assets'), exist_ok=True)

js_dir = os.path.join(build, '_expo', 'static', 'js', 'web')
js_name = [f for f in os.listdir(js_dir) if f.endswith('.js')][0]
js = open(os.path.join(js_dir, js_name), encoding='utf-8').read()


def repl(m):
    rel = m.group(1)
    name = os.path.basename(rel)
    shutil.copyfile(os.path.join(build, 'assets', rel), os.path.join(out, 'assets', name))
    return '"assets/' + name + '"'


js = re.sub(r'"/assets/([^"]+)"', repl, js)
open(os.path.join(out, 'js', 'app.js'), 'w', encoding='utf-8').write(js)

html = open(os.path.join(build, 'index.html'), encoding='utf-8').read()
html = html.replace('<!doctype html>', '<!DOCTYPE html>', 1).replace('<html lang="en">', '<html lang="tr">')
html = re.sub(r'<link rel="icon"[^>]*>', '', html)
html = re.sub(r'src="/_expo/static/js/web/[^"]+"', 'src="js/app.js"', html)
html = html.replace(
    '</title>',
    '</title>\n    <meta name="claude:search" content="Türk konfeksiyon sektörünü konu alan mobil tycoon simülasyon oyununun web önizlemesi. Oyuncu küçük bir atölyede sipariş alır, kumaş alır, işçi tutar, üretim hattını yönetir ve krizlerle uğraşarak fabrikaya büyür; haritadan yeni fabrikalar ve mağazalar açar, kendi markasını kurar. Kepenk açılışı, çizim tarzında canlı atölye sahnesi ve sekmeli mobil arayüz.">',
    1,
)
open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(html)
print('önizleme hazır:', out, sorted(os.listdir(os.path.join(out, 'assets'))))
