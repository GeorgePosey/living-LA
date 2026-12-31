"""The odds of damage by FEMA's Hazus (Earthquake Model 6.1), the full method: how far the shaking bends a type of building, from
its strength and from how the ground moves at 0.3 and at 1 second, and how likely each level of damage is at that bend.
  hazus.py        compares it with FEMA's shorter table, which knows the strongest jolt only and supposes one kind of shaking
A type: W1.HC, C2.L.MC ... (material, height, code). s, l: the shaking at 0.3 s and 1 s in g, 5% damping, as a ShakeMap of the USGS has it,
which is what FEMA says its figures are set for.
Bend and strength meet where the building, which gives way and so takes energy out of the shaking, needs just this shaking to come
this far. That point is the lesser of two: one for s, one for l. So each is worked out once along all bends (reach)."""
import json, os, numpy as np
from scipy.special import ndtr, ndtri
T = json.load(open(os.path.dirname(os.path.abspath(__file__)) + '/hazus.json', encoding='utf8')); D = np.geomspace(.005, 400, 1400)  # inches
CODE = dict(HC=0, MC=3, LC=6, PC=9, LS=12); Q = np.linspace(-3, 3, 31); W = np.exp(-Q * Q / 2); W /= W.sum()  # a weak building gives way at once, so fewer points show as steps
# how far things vary (natural log): the shaking at 0.3 and 1 s, the strength (by code), the bend a level of damage takes. For an
# earthquake that was measured the shaking varies less: FEMA keeps those figures in its software, so a test has to try some
SHAKE, STRENGTH, LEVEL = (.45, .5), dict(HC=.25, MC=.25, LC=.25, PC=.3, LS=.15), .4
def reach(t, code, long, M, k=1.):
    """The shaking at 0.3 and at 1 s that bends type t by each D. long: 0 short shaking, 1 middling, 2 long. k: times its usual strength."""
    b = T['types'][t]; Dy, Ay, Du, Au = b['strength'][code]; Dy, Ay, Au = Dy * k, Ay * k, Au * k; Du = max(Du * k, Dy * 1.05); K = Ay / Dy
    # strength: straight up to the point where it yields, along an ellipse to the last, then flat (Cao and Petersen 2006)
    x = (Au**2 * Dy - Ay**2 * Du) / (2 * Au * Dy - Ay * Dy - Ay * Du); B = Au - x; C = (Dy * B**2 * (Du - Dy) / (Ay * (Ay - x)))**.5
    A = np.where(D <= Dy, D * K, np.where(D >= Du, Au, x + B * np.sqrt(np.clip(1 - ((np.minimum(D, Du) - Du) / C)**2, 0, 1)))); S = np.clip(np.gradient(A, D), 0, K * .98)
    # what it swallows swinging that far, as damping in percent; and by how much that lessens the shaking (Newmark and Hall 1982)
    e = np.where(A < D * K * .9995, 4 * (D * K - A) * (A - D * S) / (K - S), 0); d = np.clip(b['damping'] + 100 * b['kappa'][CODE[code] + long] * e / (2 * np.pi * D * A), 5, 60)
    P = 2 * np.pi * np.sqrt(D / (A * 386.09)); far = 10**((M - 5) / 2)
    return np.maximum.accumulate(A * np.maximum(1, 2.12 / (3.21 - .68 * np.log(d)))), np.maximum.accumulate(A * np.maximum(1, 1.65 / (2.31 - .41 * np.log(d))) * np.where(P <= far, P, P * P / far))
def odds(type, s, l, M, shake=SHAKE):
    """The odds of slight, moderate, heavy and complete damage or worse, in an earthquake of magnitude M."""
    *t, code = type.split('.'); t = ''.join(t); b = T['types'][t]; m = np.array(b['drift'][code]) * b['feet'] * 12 * b['share']; long = 0 if M <= 5.5 else 1 if M < 7.5 else 2; P = 0; v = STRENGTH[code]; q = lambda x, a: np.interp(np.log(np.maximum(x, 1e-6)), np.log(a) + np.arange(len(a)) * 1e-12, np.log(D))
    for a, wa in zip(Q, W):
        n = reach(t, code, long, M, np.exp(v * a))
        for z, wz in zip(Q, W): P = P + wa * wz * ndtr((np.minimum(q(s * np.exp(shake[0] * z), n[0]), q(l * np.exp(shake[1] * z), n[1]))[..., None] - np.log(m)) / LEVEL)
    return P
if __name__ == '__main__':
    # that table supposes a strong earthquake on firm soil: 2.5 times the jolt at 0.3 s and about 1.5 times at 1 s
    x = np.geomspace(.02, 8, 200); R = []
    for k, v in T['short'].items():
        z = ndtri(np.clip(odds(k, 2.5 * x, 1.5 * x, 7.), 1e-9, 1 - 1e-9)); R.append([np.exp(np.interp(0, z[:, i], np.log(x))) / v[i] for i in range(4)])
    R = np.array(R); print(f'{len(R)} types; the jolt at which half are damaged, ours over the table, slight to complete: middle', np.median(R, 0).round(2), 'least', R.min(0).round(2), 'most', R.max(0).round(2))
