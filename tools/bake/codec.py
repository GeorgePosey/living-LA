"""Tile codec LBT2: per-component delta + zigzag + byte planes, then gzip. Same section sizes as raw, decoded in place by the client.
Run directly to convert a city baked with the old raw format:  codec.py web/public/city"""
import struct, json, gzip, zlib, os, numpy as np
def enc(a):
    if a.dtype.kind == 'i' and a.dtype.itemsize == 2:
        a = a.reshape(len(a), -1) if a.ndim > 1 else a.reshape(-1, 1); out = []
        for j in range(a.shape[1]):
            d = np.diff(a[:, j].astype('i4'), prepend=0).astype('i2').astype('i4'); z = (((d << 1) ^ (d >> 31)) & 0xffff).astype('<u2'); out += [(z & 255).astype('u1').tobytes(), (z >> 8).astype('u1').tobytes()]
        return b''.join(out)
    if a.dtype == np.uint8:
        a = a.reshape(len(a), -1); return np.diff(a.astype('i2'), axis=0, prepend=np.zeros((1, a.shape[1]), 'i2')).astype('u1').T.tobytes()
    w = a.dtype.itemsize; d = np.diff(a.reshape(-1).astype('i8'), prepend=0)
    if w == 2: d = ((d + 32768) % 65536) - 32768
    z = ((d << 1) ^ (d >> 63)).astype('u8') & ((1 << (8 * w)) - 1); return b''.join(((z >> (8 * k)) & 255).astype('u1').tobytes() for k in range(w))
def write(path, head, secs):
    body = b''; tab = {}
    for k, a in secs.items():
        if a is None or not a.size: continue
        b = enc(np.ascontiguousarray(a)); tab[k] = [len(body), int(a.size), a.dtype.str[1:], int(a.shape[-1]) if a.ndim > 1 else 1]; body += b + b'\0' * (-len(b) % 4)
    h = json.dumps({**head, 's': tab}, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    with open(path + '.gz', 'wb') as f: f.write(gzip.compress(struct.pack('<4sI', b'LBT2', len(h)) + h + body, 9, mtime=0))
def dec(b, n, t, w):
    if t == 'i2':
        m = n // w; out = np.empty((m, w), '<i2')
        for j in range(w): z = b[j * 2 * m:j * 2 * m + m].astype('u2') | (b[j * 2 * m + m:j * 2 * m + 2 * m].astype('u2') << 8); out[:, j] = np.cumsum((z >> 1).astype('i4') ^ -(z & 1).astype('i4')).astype('i2')
        return out
    if t == 'u1': return np.cumsum(b[:n].reshape(w, -1), axis=1, dtype='u1').T
    k = int(t[1]); z = sum(b[j * n:(j + 1) * n].astype('u8') << np.uint64(8 * j) for j in range(k)); d = (z >> np.uint64(1)).astype('i8') ^ -(z & np.uint64(1)).astype('i8'); return np.cumsum(d).astype('<' + t)
def read(path):
    """What write() wrote: the head and the sections."""
    b = gzip.open(path).read(); n = struct.unpack_from('<I', b, 4)[0]; h = json.loads(b[8:8 + n]); a = np.frombuffer(b, 'u1', offset=8 + n)
    return h, {k: dec(a[o:], c, t, w) for k, (o, c, t, w) in h.pop('s').items()}
def height(path, a): open(path, 'wb').write(gzip.compress(b'LBH2' + b''.join(enc(np.diff(a.astype('i4'), axis=1, prepend=0).astype('i2').reshape(-1, 1)) for _ in (0,)), 9, mtime=0))
SQ = 512  # cells along one fine square, 16 km
def split(C, m, H):
    """Heights every 31 m are small for a city and 12 MB for a county, and nothing can be shown until they are in. So a large map
    has them twice: every 62 m for the whole of it, in steps as coarse as the slope allows, which is what the page opens with;
    and in full in squares of 16 km (h/), fetched where the visitor is. A square has one more cell on every side, for the slope there."""
    os.makedirs(C + '/h', exist_ok=True); H = H.astype('<u2').astype('i4'); g = H / 16; s = np.maximum(np.abs(np.gradient(g, axis=0)), np.abs(np.gradient(g, axis=1)))[::2, ::2]; g = g[::2, ::2]
    height(C + '/height.bin.gz', np.where(s > 3, np.round(g) * 16, np.where(s > 1.2, np.round(g * 2) * 8, np.round(g * 8) * 2)).astype('i4'))
    P = np.pad(H, ((1, SQ + 2), (1, SQ + 2)), mode='edge'); m['hs'] = 2; m['tiles']['h'] = [[i, j] for j in range(-(-(m['gh'] - 1) // SQ)) for i in range(-(-(m['gw'] - 1) // SQ))]
    for i, j in m['tiles']['h']: write(f'{C}/h/{i}_{j}.bin', {}, {'h': np.diff(P[j * SQ:j * SQ + SQ + 3, i * SQ:i * SQ + SQ + 3], axis=1, prepend=0).astype('i2').reshape(-1, 1)})
def convert(f):
    b = gzip.open(f).read()
    if b[:4] == b'LBT2': return 0
    n = struct.unpack_from('<I', b, 4)[0]; h = json.loads(b[8:8 + n]); s = {}
    for k, (o, c, t, w) in h.pop('s').items(): a = np.frombuffer(b, '<' + t, c, 8 + n + o); s[k] = a.reshape(-1, w) if w > 1 else a
    write(f[:-3], h, s); return 1
if __name__ == '__main__':
    import sys, glob, hashlib; from multiprocessing import Pool
    C = sys.argv[1]; fs = [f for k in 'gfwbmltx' for f in glob.glob(f'{C}/{k}/*.gz')]
    with Pool() as p: print('converted', sum(p.imap_unordered(convert, fs, 32)), 'of', len(fs))
    m = json.load(open(C + '/meta.json')); raw = gzip.open(C + '/height.bin.gz').read()
    if raw[:4] != b'LBH2':
        full = np.frombuffer(raw, '<i2').reshape(m['gh'], m['gw'])
        if full.size > 6e6: split(C, m, full)
        else: height(C + '/height.bin.gz', full)
    H = hashlib.sha256()
    for f in sorted(fs + [f"{C}/h/{i}_{j}.bin.gz" for i, j in m['tiles'].get('h', [])]) + [C + '/height.bin.gz', C + '/shore.bin.gz', C + '/shapes.json', C + '/places.json'] + [f for f in [C + '/decks.json'] if os.path.exists(f)]: H.update(open(f, 'rb').read())
    m['v'] = H.hexdigest()[:10]; m.update(dict(decks=1) if os.path.exists(C + '/decks.json') else {}); json.dump(m, open(C + '/meta.json', 'w'), separators=(',', ':'))
    for f in ('meta.json', 'places.json', 'shapes.json'): open(f'{C}/{f}.gz', 'wb').write(gzip.compress(open(f'{C}/{f}', 'rb').read(), 9, mtime=0))
    print('city version', m['v'])
