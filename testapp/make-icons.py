# Puts the yellow TEST band on the app icons. Only needed again if the icons change: python3 testapp/make-icons.py
from PIL import Image, ImageDraw, ImageFont
import glob
f = glob.glob('/usr/share/fonts/**/DejaVuSans-Bold.ttf', recursive=True)[0]
for n in ['icon-512', 'icon-256', 'icon-192', 'apple-touch-icon', 'favicon-32']:
    im = Image.open(f'icons/{n}.png').convert('RGBA'); w, h = im.size; d = ImageDraw.Draw(im)
    y0, y1 = int(h * .60), int(h * .84); d.rectangle([0, y0, w, y1], fill='#F5B301')
    d.text((w / 2, (y0 + y1) / 2), 'TEST', font=ImageFont.truetype(f, int(h * .20)), fill='#1b1400', anchor='mm')
    im.save(f'testapp/icons/{n}.png')
