import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('L'); x0,y0,x1,y1 = map(int, sys.argv[2:6]); t = int(sys.argv[6]) if len(sys.argv) > 6 else 60
c = im.crop((x0,y0,x1,y1)).point(lambda v: 255 if v < t else 0)
b = c.getbbox(); print(','.join(str(v) for v in (b[0]+x0, b[1]+y0, b[2]+x0, b[3]+y0)) if b else '')
