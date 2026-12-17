"""Don't Fall soundtrack v2 (pastel). One 4-note signature motif, five forms.   python3 tools/music/soundtrack.py
Motif = G E G C  (a little wobble, then the catch).  Output: assets/music/*.ogg|mp3"""
import os, subprocess, wave
import numpy as np
from synth import *

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'music')
MOTIF = "G5 E5 G5 C6"
INSTR = {'bell': bell, 'musicbox': musicbox, 'marimba': marimba, 'xylo': xylo,
         'celesta': celesta, 'pluck': pluck, 'epiano': epiano}
hr = np.random.default_rng(11)                      # humanize


class Mix:
    def __init__(s, secs, tail=4.0, beat=.5):
        s.N, s.T, s.beat = int(round(secs * SR)), int(tail * SR), beat
        z = lambda: np.zeros(s.N + s.T)
        s.dl, s.dr, s.sl, s.sr, s.cl, s.cr, s.yl, s.yr = (z() for _ in range(8))   # dry, reverb send, pumped bus, echo send
        s.kicks = []

    def put(s, sig, t0, gain=1.0, pan=0.0, send=0.2, dly=0.0, h=.005, sc=False):
        if h:                                        # tiny timing + velocity wobble: sounds played, not sequenced
            t0 = max(0.0, t0 + hr.normal(0, h)); gain *= hr.uniform(.88, 1.08)
        i = int(round(t0 * SR)); n = min(len(sig), len(s.dl) - i)
        if n <= 0: return
        gl, gr = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        x = sig[:n] * gain
        (s.cl if sc else s.dl)[i:i + n] += x * gl; (s.cr if sc else s.dr)[i:i + n] += x * gr
        s.sl[i:i + n] += x * gl * send; s.sr[i:i + n] += x * gr * send
        if dly: s.yl[i:i + n] += x * gl * dly; s.yr[i:i + n] += x * gr * dly

    def render(s, name, loop, peak, pump=.45):
        n = s.N + s.T
        if s.kicks:                                  # gentle sidechain pump on pads / keys / bass
            env = np.ones(n); x = np.arange(int(.45 * SR)) / SR
            dip = 1 - pump * np.exp(-x / .11) * np.clip(x / .004, 0, 1) ** 0 
            for tk in s.kicks:
                i = int(tk * SR); m = min(len(dip), n - i)
                if m > 0: env[i:i + m] = np.minimum(env[i:i + m], dip[:m])
            s.cl, s.cr = s.cl * env, s.cr * env
        # ping-pong echo, dark and soft
        eL, eR = np.zeros(n), np.zeros(n); dt = int(.75 * s.beat * SR)
        for k in range(1, 6):
            o, a = k * dt, .5 ** k * 1.4
            if o >= n: break
            if k % 2: eR[o:] += s.yl[:n - o] * a; eL[o:] += s.yr[:n - o] * a
            else: eL[o:] += s.yl[:n - o] * a; eR[o:] += s.yr[:n - o] * a
        eL, eR = fft_filter(eL, 250, 3800), fft_filter(eR, 250, 3800)
        s.sl += eL * .5; s.sr += eR * .5

        def ir(seed):
            r = np.random.default_rng(seed); t = tt(3.0)
            x = fft_filter(r.standard_normal(len(t)), 180, 5200) * np.exp(-t * 2.0)
            x = np.concatenate([np.zeros(int(.02 * SR)), x]); return x / np.sqrt(np.sum(x ** 2))
        def rev(x, h):
            m = 1 << int(np.ceil(np.log2(len(x) + len(h))))
            return np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(h, m), m)[:len(x) + len(h)]
        def fold(x):
            m = int(np.ceil(len(x) / s.N)) * s.N; y = np.zeros(m); y[:len(x)] = x
            return y.reshape(-1, s.N).sum(0)
        wl, wr = rev(s.sl, ir(1)), rev(s.sr, ir(2)); k = .62
        dL, dR = s.dl + s.cl + eL, s.dr + s.cr + eR
        if loop:                                     # tails wrap onto the start: seamless loop
            L, R = fold(dL) + k * fold(wl), fold(dR) + k * fold(wr)
        else:
            L, R = dL[:n] + k * wl[:n], dR[:n] + k * wr[:n]
            f = np.clip((n - np.arange(n)) / (.7 * SR), 0, 1); L, R = L * f, R * f
        L, R = fft_filter(L, 35, 9500), fft_filter(R, 35, 9500)          # soften the top: pastel, not fizzy
        o = np.tanh(np.stack([L, R], 1) * 1.05); o *= peak / np.max(np.abs(o))
        wav = f'/tmp/{name}.wav'
        with wave.open(wav, 'wb') as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
            w.writeframes((o * 32767).astype('<i2').tobytes())
        os.makedirs(OUT, exist_ok=True)
        for ext, args in (('ogg', ['-c:a', 'libvorbis', '-q:a', '5']), ('mp3', ['-b:a', '160k'])):
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, *args, f'{OUT}/{name}.{ext}'], check=True)
        print(f'{name}: {len(o) / SR:.1f}s  seam={float(np.abs(o[-1] - o[0]).max()):.4f}')


# ---------- building blocks ----------
CT3 = {'C': ['C4', 'E4', 'G4'], 'G': ['B3', 'D4', 'G4'], 'Am': ['A3', 'C4', 'E4'], 'F': ['A3', 'C4', 'F4']}
CT9 = {'C': ['C4', 'E4', 'G4', 'B4', 'D5'], 'G': ['B3', 'D4', 'G4', 'A4'],          # maj9, G6, m9, maj9: sweeter than plain triads
       'Am': ['A3', 'C4', 'E4', 'G4', 'B4'], 'F': ['A3', 'C4', 'E4', 'G4']}
ROOT = {'C': 'C2', 'G': 'G2', 'Am': 'A2', 'F': 'F2'}
P1 = ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G']
P2 = ['Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'G']
ARP = [0, 1, 2, 3, 2, 1, 2, 1]
LEAD = lambda i, o, g, p=0.0, s=.25, d=0.0: (i, o, g, p, s, d)
sw = lambda k, E, swing: k * E + (E * swing if k % 2 else 0)


def melody(m, T, E, toks, leads, tr=0, swing=0.0, h=.005):
    for k, tok in enumerate(toks.split()):
        if tok == '-': continue
        for inst, o, g, pan, snd, dly in leads:
            m.put(INSTR[inst](hz(midi(tok) + tr + 12 * o)), T + sw(k, E, swing), g, pan, snd, dly, h)


def pad_bar(m, T, BAR, chord, g, tr=0):
    lo, hi = lush_pad(tuple(hz(midi(n) + tr) for n in CT9[chord]), BAR + .7)
    m.put(lo, T, .016 * g, -.55, .35, h=0, sc=True); m.put(hi, T, .016 * g, .55, .35, h=0, sc=True)


def comp_bar(m, T, E, chord, g, tr=0, swing=0.0):                   # soft electric-piano chord stabs
    for slot in (3, 6):
        for n in CT9[chord][:4]:
            m.put(epiano(hz(midi(n) + tr)), T + sw(slot, E, swing), g, -.1, .3, h=.006, sc=True)


def arp_bar(m, T, E, chord, inst, g, oct_=1, pan=-.3, tr=0, swing=0.0):
    t = [midi(n) + tr + 12 * oct_ for n in CT3[chord]]; t.append(t[0] + 12)
    for k, i in enumerate(ARP): m.put(INSTR[inst](hz(t[i])), T + sw(k, E, swing), g * (1 if k % 2 == 0 else .7), pan, .3, .15)


def bass_bar(m, T, E, chord, g=.30, tr=0, swing=0.0):
    r = midi(ROOT[chord]) + tr
    for slot, n in ((0, r), (3, r + 12), (4, r), (6, r + 7)):
        m.put(bass(hz(n), E * .8), T + sw(slot, E, swing), g, 0, .03, h=.004, sc=True)


def drums_bar(m, T, BEAT, E, kick_=True, clap_=True, hat_=True, swing=0.0):
    if kick_:
        for b in range(4): m.put(kick(), T + b * BEAT, .42, 0, .02, h=0); m.kicks.append(T + b * BEAT)
    if clap_: [m.put(softclap(), T + b * BEAT, .13, .1, .35, h=.004) for b in (1, 3)]
    if hat_:
        for k in (1, 3, 5, 7): m.put(SOFTHATS[(k + 1) % 4], T + sw(k, E, swing), .07, .25, .1, h=.003)
        for k in (0, 2, 4, 6): m.put(SOFTHATS[k % 4], T + sw(k, E, swing), .025, -.25, .1, h=.003)   # ghost shaker


def glide(f0, f1, d, vib=0.0, harm=.12):
    t = tt(d); f = f0 * (f1 / f0) ** (t / d) * (1 + vib * np.sin(2 * np.pi * 5.5 * t) * np.clip(t / d * 2, 0, 1))
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.clip(t / .01, 0, 1) * np.clip((d - t) / .08, 0, 1) * (.7 + .3 * np.exp(-t * 6))
    return (np.sin(ph) + harm * np.sin(2 * ph) + harm * .5 * np.sin(3 * ph)) * env


CEL, CELS = LEAD('celesta', 0, .17, .05, .45, .18), LEAD('celesta', 0, .09, .25, .45, .1)
BELLS, MBOXS = LEAD('bell', 0, .07, 0, .45), LEAD('musicbox', 1, .05, .35, .45, .12)
MAR, PLK, PLKS = LEAD('marimba', 0, .26, -.15, .22, .1), LEAD('pluck', -1, .16, -.05, .3, .12), LEAD('pluck', -1, .10, -.05, .3, .1)


# =====================================================================
# 1. GAMEPLAY - full kawaii arcade version (2:24 loop, 120 BPM)
# =====================================================================
def gameplay():
    BPM = 120; BEAT = 60 / BPM; BAR = 4 * BEAT; E = BEAT / 2; SW = .09
    m = Mix(72 * BAR, 6, BEAT)
    HOOK = ["G5 E5 G5 C6 - E6 C6 G5", "D5 G5 B5 G5 D6 B5 G5 -", "E6 C6 E6 A6 - C6 A5 E5", "F5 A5 C6 A5 G5 - - -",
            "G5 E5 G5 C6 - C6 E6 G5", "B5 D6 B5 G5 B5 - D6 -", "C6 A5 C6 F6 - A6 F6 C6", "G5 - B5 D6 G6 - - -"]
    BRIDGE = ["E5 - A5 - C6 - B5 A5", "A5 - C6 - F6 - E6 C6", "G5 - C6 - E6 - D6 C6", "B5 - D6 - G6 - F6 D6",
              "C6 - E6 - A6 - G6 E6", "A5 - C6 - F6 - E6 C6", "D6 - B5 - G5 - B5 D6", "G5 - - - - - - -"]
    RESP = {0: "- - - - - - - G6", 2: "- - - - - - - C7", 3: "- - - - - E6 G6 C7", 4: "- - - - - - - G6", 7: "- - - - - G6 B6 D7"}
    S = [dict(ch=P1, mel=HOOK, leads=[CEL, BELLS], pad=.9),
         dict(ch=P1, mel=HOOK, leads=[CEL, BELLS, MBOXS], hat=0, kick=2, bass=4, clap=4, resp=4, comp=4),
         dict(ch=P1, mel=HOOK, leads=[MAR, PLK, CELS, BELLS], hat=0, kick=0, bass=0, clap=0, resp=0, comp=0),
         dict(ch=P1, mel=HOOK, leads=[PLK, CEL, MBOXS], arp=('marimba', .08), hat=0, kick=0, bass=0, clap=0, resp=0, comp=0),
         dict(ch=P2, mel=BRIDGE, leads=[CEL, LEAD('epiano', -1, .14, -.1, .3), BELLS], pad=1.3, arp=('xylo', .09), hat=0, kick=4, bass=4, clap=4),
         dict(ch=P1, mel=HOOK, leads=[MAR, PLK, CELS, BELLS, MBOXS], arp=('xylo', .06), hat=0, kick=0, bass=0, clap=0, resp=0, comp=0),
         dict(ch=P1, mel=HOOK, leads=[MAR, PLK, MBOXS, BELLS], tr=2, arp=('marimba', .07), hat=0, kick=0, bass=0, clap=0, resp=0, comp=0),
         dict(ch=P1, mel=HOOK, leads=[MAR, PLK, CEL, BELLS, MBOXS], arp=('xylo', .06), hat=0, kick=0, bass=0, clap=0, resp=0, comp=0),
         dict(ch=P1, mel=HOOK, leads=[CEL, BELLS], hat=0, hat_to=4, bass=0, bass_to=4)]
    for si, s in enumerate(S):
        tr = s.get('tr', 0)
        for b in range(8):
            T = (si * 8 + b) * BAR; ch = s['ch'][b]
            pad_bar(m, T, BAR, ch, s.get('pad', 1.0), tr)
            melody(m, T, E, s['mel'][b], s['leads'], tr, SW)
            if s.get('arp'): arp_bar(m, T, E, ch, s['arp'][0], s['arp'][1], 1, -.3, tr, SW)
            if s.get('comp') is not None and b >= s['comp']: comp_bar(m, T, E, ch, .035, tr, SW)
            if s.get('resp') is not None and b >= s['resp'] and b in RESP:
                for k, tok in enumerate(RESP[b].split()):
                    if tok != '-': m.put(bloop(hz(midi(tok) + tr)), T + sw(k, E, SW), .10, .3, .3, .25)
            if s.get('bass') is not None and s['bass'] <= b < s.get('bass_to', 8): bass_bar(m, T, E, ch, .30, tr, SW)
            if s.get('kick') is not None and b >= s['kick']: drums_bar(m, T, BEAT, E, True, False, False)
            if s.get('clap') is not None and b >= s['clap']: drums_bar(m, T, BEAT, E, False, True, False)
            if s.get('hat') is not None and s['hat'] <= b < s.get('hat_to', 8): drums_bar(m, T, BEAT, E, False, False, True, SW)
    m.render('gameplay', True, .89)


# =====================================================================
# 2. MENU - soft music-box version (16 bars, 92 BPM, drumless loop)
# =====================================================================
def menu():
    BPM = 92; BEAT = 60 / BPM; BAR = 4 * BEAT; E = BEAT / 2; SW = .05
    m = Mix(16 * BAR, 5, BEAT)
    p1 = ["G5 E5 G5 C6 - - - -", "D6 B5 D6 G6 - - - -", "E6 C6 E6 A6 - - - -", "C6 A5 C6 F6 - - - -",
          "G5 E5 G5 C6 - - - -", "D6 B5 D6 G6 - - - -", "C6 A5 C6 F6 - - - -", "D6 - B5 - G5 - - -"]
    p2 = ["G5 E5 G5 C6 - E6 D6 C6", "D6 B5 D6 G6 - B6 A6 G6", "E6 C6 E6 A6 - C7 B6 A6", "C6 A5 C6 F6 - A6 G6 F6",
          "G5 E5 G5 C6 E6 - G6 -", "D6 B5 D6 G6 B6 - D7 -", "C6 A5 C6 F6 A6 G6 F6 E6", "D6 - B5 - G5 - - -"]
    for pas, toks in enumerate((p1, p2)):
        leads = [LEAD('musicbox', 0, .20, -.05, .45, .2), LEAD('epiano', -1, .12, -.1, .35, .1)]
        if pas: leads += [LEAD('celesta', 0, .08, .25, .5, .15)]
        for b in range(8):
            T = (pas * 8 + b) * BAR; ch = P1[b]
            pad_bar(m, T, BAR, ch, 1.15)
            melody(m, T, E, toks[b], leads, 0, SW, h=.008)
            arp_bar(m, T, E, ch, 'musicbox', .04 + .015 * pas, 0, -.35, 0, SW)
            if pas:
                for n in CT9[ch][:3]: m.put(epiano(hz(midi(n) - 12)), T + .02, .05, -.1, .35, h=.006)
            r = midi(ROOT[ch]) + 12
            for beat in (0, 2): m.put(bass(hz(r), BEAT * 1.6), T + beat * BEAT, .16, 0, .03, h=.004)
    m.render('menu', True, .62)


# =====================================================================
# 3. VICTORY - faster, sparkling (4 bars, 140 BPM, one-shot)
# =====================================================================
def victory():
    BPM = 140; BEAT = 60 / BPM; BAR = 4 * BEAT; E = BEAT / 2
    m = Mix(4 * BAR, 3.5, BEAT)
    mel_ = ["G5 E5 G5 C6 G5 C6 E6 G6", "A5 F5 A5 C6 A5 C6 F6 A6", "B5 G5 B5 D6 B5 D6 G6 B6"]
    ch = ['C', 'F', 'G', 'C']
    leads = [LEAD('celesta', 0, .17, .05, .45, .2), LEAD('bell', 0, .08, 0, .4), LEAD('musicbox', 1, .08, .3, .45, .15),
             LEAD('marimba', 0, .24, -.2, .2, .08), LEAD('pluck', -1, .14, -.05, .3, .1)]
    for b in range(3):
        T = b * BAR
        melody(m, T, E, mel_[b], leads, 0, .0, h=.003); pad_bar(m, T, BAR, ch[b], 1.2)
        bass_bar(m, T, E, ch[b], .28); drums_bar(m, T, BEAT, E); comp_bar(m, T, E, ch[b], .04)
        for k in range(16): m.put(SOFTHATS[k % 4], T + k * E / 2, .035, .3, .1, h=.002)
    T = 3 * BAR                                                                  # the big final chord
    pad_bar(m, T, BAR, 'C', 2.0)
    for n, g in (("C6", .18), ("E6", .15), ("G6", .15), ("C7", .12)): m.put(celesta(hz(midi(n))), T, g, 0, .5, .2, h=0)
    for n in ("C5", "G5", "E5"): m.put(marimba(hz(midi(n))), T, .24, -.2, .2, h=0)
    for n in ("E4", "G4", "B4", "D5"): m.put(epiano(hz(midi(n))), T, .06, 0, .4, h=0)
    m.put(bass(hz(midi('C2')), BAR * .7), T, .34, 0, .03, h=0); m.put(kick(), T, .5, 0, .02, h=0); m.kicks.append(T)
    m.put(softclap(), T, .14, .1, .35, h=0)
    m.put(fft_filter(rng.standard_normal(int(1.8 * SR)), 4500, 11000) * np.exp(-tt(1.8) * 2.8) * .30, T, .10, 0, .4, h=0)
    pent = ["C7", "D7", "E7", "G7", "A7", "C8"]
    for i in range(16):                                                           # glitter shower
        m.put(celesta(hz(midi(pent[(i * 5) % 6]))), T + .12 + i * .105, .10 * (1 - i / 22), (-1) ** i * .5, .5, .25, h=.004)
    m.render('victory', False, .9)


# =====================================================================
# 4. DEFEAT - silly, slightly descending (one-shot, ~3 s)
# =====================================================================
def defeat():
    m = Mix(3.0, 1.8, .5)
    for t0, n in ((0, "G5"), (.30, "E5"), (.60, "C5")):                            # the motif, sinking
        f = hz(midi(n)); m.put(glide(f, f * .96, .26), t0, .14, .1, .25, h=0); m.put(marimba(f / 2), t0, .18, -.2, .15, h=0)
    f = hz(midi("G4"))
    m.put(glide(f, f * .62, 1.35, vib=.035), .92, .16, 0, .3, h=0)                 # wah-wah-womp
    m.put(bass(hz(midi("C2")), 1.0), .92, .2, 0, .02, h=0)
    for t0 in (2.45, 2.66): m.put(bloop(hz(midi("C4")), .09), t0, .12, .2, .15, h=0)   # cheeky two-blip ending
    m.render('defeat', False, .8)


# =====================================================================
# 5. NEW ROUND - short signature jingle (~1 s one-shot)
# =====================================================================
def newround():
    E = .2
    m = Mix(1.0, 1.9, .5)
    for k, n in enumerate(MOTIF.split()):
        f = hz(midi(n)); m.put(celesta(f), k * E, .24, 0, .45, .2, h=0); m.put(bell(f), k * E, .08, 0, .4, h=0)
        m.put(pluck(f / 2), k * E, .13, -.05, .3, h=0)
    T = 4 * E
    for n, g in (("C6", .18), ("E6", .15), ("G6", .15)): m.put(celesta(hz(midi(n))), T, g, 0, .5, .2, h=0)
    for n in ("E4", "G4", "B4", "D5"): m.put(epiano(hz(midi(n))), T, .06, 0, .4, h=0)
    m.put(marimba(hz(midi("C5"))), T, .26, -.2, .2, h=0); m.put(kick(), T, .42, 0, .02, h=0)
    lo, hi = lush_pad(tuple(hz(midi(n)) for n in CT9['C']), 1.4)
    m.put(lo, T, .02, -.5, .3, h=0); m.put(hi, T, .02, .5, .3, h=0)
    m.render('newround', False, .85)


if __name__ == '__main__':
    for fn in (gameplay, menu, victory, defeat, newround): fn()
