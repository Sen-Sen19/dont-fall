"""Shared synth voices for the Don't Fall soundtrack (numpy only)."""
import numpy as np, wave, shutil, subprocess

SR = 44100
BPM = 120
BEAT = 60 / BPM
BAR = 4 * BEAT
E = BEAT / 2                       # one 8th note
BARS = 72
N = int(round(BARS * BAR * SR))    # loop length in samples
TAIL = 6 * SR
rng = np.random.default_rng(7)

# ---------- notes ----------
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(n):
    return 12 * (int(n[-1]) + 1) + NAMES[n[0]]


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def tt(d):
    return np.arange(int(d * SR)) / SR


def fft_filter(x, lo=None, hi=None):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    mask = np.ones_like(f)
    if lo: mask *= 1 / (1 + (lo / np.maximum(f, 1)) ** 4)
    if hi: mask *= 1 / (1 + (f / hi) ** 4)
    return np.fft.irfft(X * mask, len(x))


# ---------- instruments ----------
def bell(f):
    t = tt(2.4)
    parts = [(1, 1.0, 2.2), (2.0, .45, 3.5), (3.01, .25, 5.5), (4.2, .13, 8), (5.4, .07, 12)]
    s = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-d * t) for r, a, d in parts)
    return s * np.clip(t / .003, 0, 1)


def musicbox(f):
    t = tt(1.3)
    parts = [(1, 1.0, 4.5), (2.0, .35, 8), (4.0, .18, 14), (6.1, .06, 20)]
    s = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-d * t) for r, a, d in parts)
    return s * np.clip(t / .002, 0, 1)


def marimba(f):
    t = tt(.9)
    s = (np.sin(2 * np.pi * f * t) * np.exp(-5.5 * t)
         + .5 * np.sin(2 * np.pi * 4 * f * t) * np.exp(-24 * t)
         + .25 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-10 * t))
    return s * np.clip(t / .002, 0, 1)


def xylo(f):
    t = tt(.7)
    s = (np.sin(2 * np.pi * f * t) * np.exp(-8 * t)
         + .45 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-30 * t)
         + .2 * np.sin(2 * np.pi * 6 * f * t) * np.exp(-45 * t))
    return s * np.clip(t / .0015, 0, 1)


def pulse(f, d, duty=.25):
    t = tt(d + .04)
    K = max(1, min(14, int(11000 / f)))
    s = sum(np.sin(np.pi * k * duty) / k ** 1.1 * np.cos(2 * np.pi * k * f * t - np.pi * k * duty)
            for k in range(1, K + 1))
    env = (.55 + .45 * np.exp(-t / .06)) * np.clip(t / .004, 0, 1) * np.clip((d + .04 - t) / .04, 0, 1)
    return s * env * (2 / np.pi)


def bass(f, d):
    t = tt(d + .12)
    s = np.sin(2 * np.pi * f * t) + .3 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-6 * t)
    env = np.clip(t / .006, 0, 1) * (.65 + .35 * np.exp(-5 * t)) * np.clip((d + .12 - t) / .1, 0, 1)
    return s * env


def kick():
    t = tt(.32)
    ph = 2 * np.pi * np.cumsum(46 + 95 * np.exp(-t * 38)) / SR
    return np.sin(ph) * np.exp(-t * 11) * np.clip(t / .001, 0, 1)


def clap():
    t = tt(.22)
    n = fft_filter(rng.standard_normal(len(t)), 900, 3600)
    env = np.exp(-t * 28)
    for off in (.012, .024):
        env += np.where(t > off, np.exp(-(t - off) * 28), 0) * .0  # (soft: single smooth burst)
    env = np.exp(-t * 24) * np.clip(t / .004, 0, 1)
    return n * env * 3


HATS = [fft_filter(rng.standard_normal(int(.07 * SR)), 7000, 15000) * np.exp(-tt(.07) * 60) * 4
        for _ in range(4)]


def pad(freqs, d):
    t = tt(d)
    a = .5
    env = np.sin(np.clip(np.minimum(t / a, (d - t) / a), 0, 1) * np.pi / 2) ** 2
    lo = sum(np.sin(2 * np.pi * f * .998 * t) + .25 * np.sin(2 * np.pi * 2 * f * .998 * t) for f in freqs)
    hi = sum(np.sin(2 * np.pi * f * 1.002 * t) + .25 * np.sin(2 * np.pi * 2 * f * 1.002 * t) for f in freqs)
    return lo * env, hi * env




# ---------- pastel voices (v2): warm, detuned, soft-edged ----------
def celesta(f):
    t = tt(2.0)
    s = (np.sin(2 * np.pi * f * t) * np.exp(-2.4 * t) + .20 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-4 * t)
         + .05 * np.sin(2 * np.pi * 5.4 * f * t) * np.exp(-10 * t))
    return s * np.clip(t / .006, 0, 1)


def pluck(f):
    t = tt(1.2); s = 0
    K = max(2, min(16, int(8000 / f)))
    for det in (-.0035, .0035):
        for k in range(1, K + 1):
            s = s + np.sin(2 * np.pi * k * f * (1 + det) * t) / k * np.exp(-t * (1.2 + 1.1 * k))
    return s * np.clip(t / .007, 0, 1) * np.exp(-t * 1.3) * .45


def epiano(f):
    t = tt(1.6)
    s = np.sin(2 * np.pi * f * t + 1.5 * np.exp(-5 * t) * np.sin(2 * np.pi * f * t)) * np.exp(-2.0 * t)
    s += .10 * np.sin(2 * np.pi * 7 * f * t) * np.exp(-14 * t)
    return s * np.clip(t / .004, 0, 1) * .8


def bloop(f, d=.13):
    t = tt(d)
    ph = 2 * np.pi * np.cumsum(f * (.93 + .07 * np.minimum(t / .035, 1))) / SR
    return (np.sin(ph) + .12 * np.sin(2 * ph)) * np.clip(t / .006, 0, 1) * np.exp(-t * 15)


def lush_pad(freqs, d):
    t = tt(d); a = .7
    env = np.sin(np.clip(np.minimum(t / a, (d - t) / a), 0, 1) * np.pi / 2) ** 2
    sides = []
    for dets, ph0 in (((-.004, .0015), 0.0), ((-.0015, .004), 1.7)):
        s = 0
        for f in freqs:
            for det in dets:
                for k in range(1, 6):
                    s = s + np.sin(2 * np.pi * k * f * (1 + det) * t + k * ph0) / k ** 1.7
        sides.append(s * env * (.9 + .1 * np.sin(2 * np.pi * .17 * t + ph0)))
    return sides


def softclap():
    t = tt(.26)
    n = fft_filter(rng.standard_normal(len(t)), 700, 2800)
    return n * np.exp(-t * 17) * np.clip(t / .006, 0, 1) * 3


SOFTHATS = [fft_filter(rng.standard_normal(int(.09 * SR)), 5500, 11000) * np.exp(-tt(.09) * 45) * 3.5 for _ in range(4)]

from functools import lru_cache
for _n in ('bell', 'musicbox', 'marimba', 'xylo', 'celesta', 'pluck', 'epiano', 'bloop'):
    globals()[_n] = lru_cache(maxsize=None)(globals()[_n])
lush_pad = lru_cache(maxsize=None)(lambda fr, d, _f=lush_pad: _f(fr, d))
