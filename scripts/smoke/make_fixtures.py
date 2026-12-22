# /// script
# dependencies = ["pillow"]
# ///
from PIL import Image, ImageDraw
import sys, os
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
# Synthetic grayscale image that stands in for a CT slice
g = Image.new("L", (512, 512), 20)
d = ImageDraw.Draw(g)
d.ellipse((96, 96, 416, 416), fill=140, outline=230, width=6)
d.rectangle((230, 230, 290, 290), fill=250)
g.convert("RGB").save(f"{out}/ct_dummy.png")
# Synthetic colour image that stands in for an endoscopic photo
c = Image.new("RGB", (640, 480), (180, 60, 50))
d = ImageDraw.Draw(c)
d.ellipse((200, 120, 440, 360), fill=(230, 120, 100))
d.ellipse((300, 220, 340, 260), fill=(255, 240, 200))
c.save(f"{out}/endo_dummy.jpg", quality=90)
# For the tilt checks: a single bright marker near the top left, so its centroid can be tracked
t = Image.new("L", (512, 512), 10)
d = ImageDraw.Draw(t)
d.rectangle((96, 96, 160, 160), fill=255)
t.convert("RGB").save(f"{out}/tilt_marker.png")
# LZW-compressed TIFF, as imaging workstations often export
g.save(f"{out}/ct_dummy_lzw.tif", compression="tiff_lzw")
print("ok")
