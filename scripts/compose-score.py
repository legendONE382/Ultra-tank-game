"""Render the original Ironfront action and battle loops. Requires NumPy and lameenc."""
import argparse
import pathlib

import numpy as np

SR = 32000
TAU = np.pi * 2


def render(battle):
    bpm = 100 if battle else 74
    beat = 60 / bpm
    bars = 24 if battle else 16
    span = bars * 4 * beat
    buf = np.zeros((int(SR * (span + 8)), 2), dtype=np.float32)
    rng = np.random.default_rng(164 if battle else 82)
    chords = [([38, 50, 53, 57, 64], 38), ([34, 46, 53, 57, 62], 34), ([29, 53, 57, 60, 67], 29), ([36, 48, 55, 58, 62], 36)]

    def put(start, t, y, pan, gain):
        idx = int(start * SR)
        if idx + t.size > len(buf):
            return
        buf[idx:idx + t.size, 0] += y * gain * np.sqrt((1-pan)/2)
        buf[idx:idx + t.size, 1] += y * gain * np.sqrt((1+pan)/2)

    def note(start, dur, midi, role, gain, pan=0):
        t = np.arange(int(dur * SR), dtype=np.float32)/SR
        f = 440 * 2 ** ((midi - 69)/12)
        a = TAU * t * f
        if role == 'pad':
            y = sum(np.sin(a*k*d + rng.uniform(0, 6)) * amp/5
                    for d in (0.995, 0.998, 1, 1.003, 1.006)
                    for k, amp in enumerate([0, 1, .31, .13, .07, .04]))
            env = np.minimum(1, t/1.07)**1.7 * np.minimum(1, (dur-t)/1.4)
            y *= (.84 + .16*np.sin(t*TAU*.53+pan))
        elif role == 'bow':
            a += .19 * np.sin(TAU*4.3*t)
            y = np.sin(a) + .4*np.sin(2*a) + .21*np.sin(3*a) + .12*np.sin(5*a)
            env = np.minimum(1,t/.116)**.8 * np.minimum(1,(dur-t)/.23) * np.exp(-t*.29)
        elif role == 'bass':
            y = np.sin(a) + .34*np.sin(a*2+.2) + .14*np.sin(a*3)
            env = np.minimum(1,t/.014) * np.exp(-t*4.5) * np.minimum(1,(dur-t)/.05)
        else:
            y = np.sin(a)*np.exp(-t*1.3) + .34*np.sin(a*2.011)*np.exp(-t*3.3) + .23*np.sin(a*3.995)*np.exp(-t*5.91) + .19*np.sin(a*6.98)*np.exp(-t*15)
            y += rng.normal(0,.09,t.size)*np.exp(-t*115)
            env = np.minimum(1,t*90)*np.minimum(1,(dur-t)/.37)
        put(start,t,y*env,pan,gain)

    def drum(start, kind, gain, pan):
        t = np.arange(int(1.2*SR), dtype=np.float32)/SR
        noise=rng.normal(0,1,t.size)
        if kind == 'taiko':
            y = np.sin(TAU*(42*t+42*(1-np.exp(-t*18))/18))*np.exp(-t*6.8)
            y += .26*np.sin(TAU*105*t)*np.exp(-t*11) + .23*noise*np.exp(-t*51)
        elif kind == 'snare':
            y = .46 * (noise - np.roll(noise,1)) * np.exp(-t*21) + .35*np.sin(TAU*179*t)*np.exp(-t*28)
        else:
            y = .72 * (noise - np.roll(noise,1))*np.exp(-t*57)
        put(start,t,y*np.minimum(1,t*240)*np.minimum(1,(1.2-t)/.13),pan,gain)

    melody = [[69,72,74,65,67], [69,72,77,76,69], [72,69,67,65,69], [67,70,74,72,67]]
    for bar in range(bars):
        phrase = bar//2 % 4
        notes, root=chords[phrase]
        start = bar*beat*4
        if bar%2==0:
            for i,n in enumerate(notes):
                note(start - min(start,.21), 8*beat+1.6, n, 'pad', (.043 if battle else .068)*(1-i*.10), [-.38,.27,-.4,.36,.12][i])
        if battle:
            for i, count in enumerate([0,.75,1.5,2.0,2.5,3.25,3.75]):
                note(start+count*beat,.88,root+(12 if i%5==4 else 0),'bass',.19 if i in [0,3] else .124,-.08)
            for i, count in enumerate([0, 1.5, 2.5, 3.5] if bar%4==3 else [0, 2, 3.25]):
                drum(start+count*beat,'taiko',.33 if i==0 else .19, (-1)**i*.14)
            for count in [1,3]: drum(start+count*beat,'snare',.118,.16)
            for i in range(8): drum(start+i*.5*beat,'tick',.019+i%2*.013,(-1)**i*.46)
            for i, count in enumerate([0,.5,1.25,2,2.75,3.5]):
                pitch = (notes[1:]+[notes[1]+12])[(i+bar)%5]
                note(start+count*beat, max(.21,beat*.64), pitch, 'bow', .098 if i in (0,3) else .057, (-1)**i*.39)
            if bar%4 in (1,2,3):
                for i, count in enumerate([.25,1.25,2.75]):
                    note(start+count*beat,beat*(1 if i==2 else .89),melody[phrase][(i+bar//4)%5],'bell',.061,.35)
        else:
            if bar%4 in (0,2,3):
                for i,count in enumerate([.0,1.25,2.75] if bar%4!=3 else [.5,2.5]):
                    note(start+count*beat, beat*3.4, melody[phrase][(bar//4+i)%5]-12,'bell',.166 if i==0 else .101, -.24+i*.25)
                    if bar>=4 and bar%4==2:
                        note(start+(count+.56)*beat,beat*2.1,melody[phrase][(bar//4+i+2)%5],'bell',.055,.47)
            if bar%4 in (1,2):
                note(start+1.4*beat,2.8*beat,notes[2],'bow',.075,.26)
            if bar%2==0: drum(start,'taiko',.063,-.18)

    # Sparse stereo echoes and a circular tail make the tracks loop without an abrupt reverb cut.
    dry = buf.copy()
    for delay, amount in [(0.18,.13),(.33,.12),(.49,.084),(.71,.054),(.99,.035),(1.31,.018)]:
        n = int(delay*SR)
        buf[n:] += dry[:-n,::-1]*amount
    limit=int(span*SR)
    buf[:len(buf)-limit] += buf[limit:]*.78
    audio=buf[:limit]
    audio=np.tanh(audio * (1.21 if battle else 1.48))
    return (audio*32720).astype('<i2')



def render_action():
    """Driving 140 BPM hybrid-orchestral action loop for the command screen."""
    bpm = 140
    beat = 60.0 / bpm
    bars = 32
    span = bars * 4 * beat
    n = int(SR * (span + 3.0))
    rng = np.random.default_rng(1944)

    drums = np.zeros((n, 2), dtype=np.float32)
    music = np.zeros((n, 2), dtype=np.float32)
    send = np.zeros((n, 2), dtype=np.float32)
    kicks = []

    def place(bus, start, sig, pan=0.0, gain=1.0, rev=0.0):
        i = int(start * SR)
        if i < 0:
            sig = sig[-i:]
            i = 0
        if i >= n or sig.size == 0:
            return
        m = min(sig.size, n - i)
        sig = sig[:m]
        gl = np.sqrt((1.0 - pan) * 0.5) * gain
        gr = np.sqrt((1.0 + pan) * 0.5) * gain
        bus[i:i + m, 0] += sig * gl
        bus[i:i + m, 1] += sig * gr
        if rev:
            send[i:i + m, 0] += sig * gl * rev
            send[i:i + m, 1] += sig * gr * rev

    def hz(midi):
        return 440.0 * 2 ** ((midi - 69) / 12)

    def bass_note(freq, dur):
        t = np.arange(int(dur * SR), dtype=np.float32) / SR
        a = TAU * freq * t
        y = (np.sin(a) + 0.42*np.sin(2*a) + 0.24*np.sin(3*a)
             + 0.14*np.sin(4*a) + 0.08*np.sin(5*a))
        y = np.tanh(y * 2.4)
        e = np.clip(t / 0.004, 0, 1) * np.exp(-t * 8.5) * np.clip((dur - t) / 0.02, 0, 1)
        return y * e

    def stab_note(freqs, dur):
        t = np.arange(int(dur * SR), dtype=np.float32) / SR
        y = np.zeros_like(t)
        for f in freqs:
            a = TAU * f * t
            y += (np.sin(a) + np.sin(2*a)/2 + np.sin(3*a)/3 + np.sin(4*a)/4
                  + np.sin(5*a)/5 + np.sin(6*a)/6 + np.sin(7*a)/7)
        y = np.tanh(y * 1.7)
        e = (np.clip(t / 0.006, 0, 1) * (0.55 + 0.45*np.exp(-t/0.10))
             * np.clip((dur - t) / 0.06, 0, 1))
        return y * e

    def lead_note(freq, dur):
        t = np.arange(int(dur * SR), dtype=np.float32) / SR
        vib = 0.9 * np.sin(TAU * 5.4 * t) * np.clip(t / 0.2, 0, 1)
        a = TAU * freq * t + vib
        y = (np.sin(a) + np.sin(3*a)/3 + np.sin(5*a)/5
             + np.sin(7*a)/7 + np.sin(9*a)/9)
        y = np.tanh(y * 1.25)
        e = (np.clip(t / 0.018, 0, 1) * (0.72 + 0.28*np.exp(-t/0.25))
             * np.clip((dur - t) / 0.09, 0, 1))
        return y * e

    def string_note(freq, dur):
        t = np.arange(int(dur * SR), dtype=np.float32) / SR
        y = np.zeros_like(t)
        for det in (-0.0035, 0.0, 0.0035):
            a = TAU * freq * (1 + det) * t
            y += (np.sin(a) + np.sin(2*a)/2 + np.sin(3*a)/3
                  + np.sin(4*a)/4 + np.sin(5*a)/5 + np.sin(6*a)/6)
        y = np.tanh(y * 0.9)
        e = (np.clip(t / 0.025, 0, 1) * (0.6 + 0.4*np.exp(-t/0.5))
             * np.clip((dur - t) / 0.10, 0, 1))
        return y * e * (0.9 + 0.1*np.sin(TAU * 5.5 * t))

    def pad_note(freqs, dur):
        t = np.arange(int(dur * SR), dtype=np.float32) / SR
        y = np.zeros_like(t)
        for f in freqs:
            for det in (-0.002, 0.002):
                a = TAU * f * (1 + det) * t
                y += np.sin(a) + np.sin(2*a)/2 + np.sin(3*a)/3 + np.sin(4*a)/4
        y = np.tanh(y * 0.7)
        e = (np.clip(t / 0.35, 0, 1) * np.clip((dur - t) / 0.4, 0, 1)
             * (0.85 + 0.15*np.sin(TAU * 0.37 * t)))
        return y * e

    def kick(dur=0.42):
        t = np.arange(int(dur * SR), dtype=np.float32) / SR
        f = 44.0 + 105.0 * np.exp(-t * 30.0)
        ph = TAU * np.cumsum(f, dtype=np.float32) / SR
        y = np.sin(ph) * np.exp(-t * 6.5)
        click = rng.normal(0, 1, t.size).astype(np.float32) * np.exp(-t * 160.0) * 0.55
        return np.tanh((y + click) * 1.7) * np.clip((dur - t) / 0.03, 0, 1)

    def snare(dur=0.30, tone=185.0):
        t = np.arange(int(dur * SR), dtype=np.float32) / SR
        nz = rng.normal(0, 1, t.size).astype(np.float32)
        nz = nz - np.roll(nz, 1)
        y = nz * np.exp(-t * 20.0) * 0.55 + np.sin(TAU * tone * t) * np.exp(-t * 28.0) * 0.45
        return np.tanh(y * 1.4) * np.clip((dur - t) / 0.02, 0, 1)

    def hat(dur=0.11, open_=False):
        t = np.arange(int(dur * SR), dtype=np.float32) / SR
        nz = rng.normal(0, 1, t.size).astype(np.float32)
        nz = nz - np.roll(nz, 2)
        y = nz * np.exp(-t * (14.0 if open_ else 70.0)) * 0.5
        return y * np.clip((dur - t) / 0.02, 0, 1)

    def tom(dur=0.28, f0=180.0, f1=95.0):
        t = np.arange(int(dur * SR), dtype=np.float32) / SR
        f = f1 + (f0 - f1) * np.exp(-t * 18.0)
        ph = TAU * np.cumsum(f, dtype=np.float32) / SR
        y = np.sin(ph) * np.exp(-t * 10.0) + 0.15 * rng.normal(0, 1, t.size) * np.exp(-t * 40.0)
        return np.tanh(y * 1.2) * np.clip((dur - t) / 0.03, 0, 1)

    def crash(dur=2.4):
        t = np.arange(int(dur * SR), dtype=np.float32) / SR
        nz = rng.normal(0, 1, t.size).astype(np.float32)
        nz = nz - np.roll(nz, 1)
        metal = sum(np.sin(TAU * f * t + rng.uniform(0, 6)) for f in (317, 487, 691, 1023, 1567))
        y = nz * np.exp(-t * 2.6) * 0.6 + metal * 0.06 * np.exp(-t * 3.2)
        return np.tanh(y * 1.1) * np.clip((dur - t) / 0.05, 0, 1)

    chords = {
        'Dm': (38, 3, [74, 77, 81, 77]),
        'Bb': (34, 4, [70, 74, 77, 74]),
        'F': (41, 4, [72, 77, 81, 77]),
        'C': (36, 4, [72, 76, 79, 76]),
        'Gm': (43, 3, [74, 79, 82, 79]),
        'A': (45, 4, [73, 76, 81, 76]),
    }
    prog = ['Dm', 'Dm', 'Bb', 'Bb', 'F', 'F', 'C', 'C',
            'Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Gm', 'A', 'A',
            'Dm', 'Dm', 'Bb', 'Bb', 'F', 'F', 'C', 'C',
            'Gm', 'Gm', 'Bb', 'Bb', 'A', 'A', 'Dm', 'Dm']

    for bar in range(bars):
        root, third, lead = chords[prog[bar]]
        start = bar * 4 * beat
        intense = bar >= 24
        breakdown = 16 <= bar < 18
        fill = bar % 8 == 7
        chord = [root + 12, root + 12 + third, root + 19, root + 24]

        for s in range(16):
            if breakdown and s % 2 == 1:
                continue
            note = root + (12 if s in (6, 14) else 0) + (7 if s == 11 else 0)
            accent = 1.0 if s % 4 == 0 else (0.85 if s % 2 == 0 else 0.7)
            place(music, start + s * beat / 4, bass_note(hz(note), beat * 0.42),
                  gain=0.30 * accent, rev=0.08)

        if breakdown:
            kick_times = [0.0, 2.5]
            snare_times = [2.0] if bar == 16 else []
            hat_times = [i * 0.5 for i in range(8)]
        else:
            kick_times = [0.0, 1.0, 2.0, 3.0]
            if intense or fill:
                kick_times += [3.5]
            snare_times = [1.0, 3.0]
            hat_times = [i * 0.5 for i in range(8)]
            if intense:
                hat_times += [i * 0.5 + 0.25 for i in range(8)]

        for k in kick_times:
            place(drums, start + k * beat, kick(), gain=0.85)
            kicks.append(start + k * beat)
        for s in snare_times:
            place(drums, start + s * beat, snare(), gain=0.42, pan=0.05, rev=0.25)
        for i, h in enumerate(hat_times):
            place(drums, start + h * beat, hat(open_=(i % 4 == 3)),
                  pan=0.25 if i % 2 else -0.2, gain=0.16 if i % 2 else 0.12)

        if bar == 17:
            for i in range(8):
                place(drums, start + (2.0 + i * 0.25) * beat, snare(tone=160 + i * 8),
                      gain=0.10 + i * 0.035, pan=0.1, rev=0.2)
        if fill:
            for i, tt in enumerate([2.5, 3.0, 3.5, 3.75]):
                place(drums, start + tt * beat, tom(f0=170 - i * 12, f1=90),
                      gain=0.22 + i * 0.02, pan=-0.3 if i % 2 else 0.3, rev=0.18)
        if bar in (0, 8, 18, 24, 30):
            place(drums, start, crash(), gain=0.30, rev=0.35)

        if breakdown:
            if bar == 16:
                place(music, start, stab_note([hz(m) for m in chord], beat * 3.5),
                      gain=0.22, rev=0.3)
                place(music, start, pad_note([hz(m) for m in chord], beat * 3.8),
                      gain=0.16, rev=0.4)
        else:
            pattern = [0.0, 0.5, 1.5, 2.0, 2.75, 3.25] if intense else [0.0, 0.75, 1.5, 2.25, 3.0]
            for i, s in enumerate(pattern):
                place(music, start + s * beat, stab_note([hz(m) for m in chord], beat * 0.28),
                      pan=-0.15 if i % 2 else 0.15, gain=0.20, rev=0.12)
            for i in range(8):
                place(music, start + i * beat * 0.5, string_note(hz(chord[i % 4]), beat * 0.34),
                      pan=-0.35 if i % 2 else 0.3, gain=0.10, rev=0.2)

        if bar % 2 == 0 and not breakdown:
            place(music, start, pad_note([hz(m) for m in chord], beat * 7.2),
                  gain=0.10, rev=0.45)

        if not breakdown:
            motif = [m + 12 for m in lead] if intense else lead
            rhythm = [(0.0, 0.55), (0.75, 0.5), (1.5, 0.55), (2.5, 1.1)] if bar % 2 == 0 else \
                     [(0.0, 0.5), (0.75, 0.45), (1.5, 0.5), (2.25, 1.5)]
            for (s, d), m in zip(rhythm, motif):
                place(music, start + s * beat, lead_note(hz(m), beat * d),
                      pan=0.05, gain=0.14, rev=0.3)

    sc = np.ones(n, dtype=np.float32)
    for t0 in kicks:
        i = int(t0 * SR)
        j = min(n, i + int(0.34 * SR))
        if i >= n:
            continue
        dt = np.arange(j - i, dtype=np.float32) / SR
        sc[i:j] = np.minimum(sc[i:j], 1.0 - 0.45 * np.exp(-dt / 0.075))
    music *= sc[:, None]
    send *= sc[:, None]

    def make_ir(seed, seconds=1.5, decay=0.30):
        r = np.random.default_rng(seed)
        m = int(seconds * SR)
        t = np.arange(m, dtype=np.float32) / SR
        ir = r.normal(0, 1, m).astype(np.float32) * np.exp(-t / decay)
        ir[:int(0.012 * SR)] = 0.0
        spec = np.fft.rfft(ir)
        f = np.fft.rfftfreq(m, 1.0 / SR)
        spec /= 1.0 + (f / 5200.0) ** 2
        ir = np.fft.irfft(spec, m).astype(np.float32)
        ir /= np.sqrt(np.sum(ir * ir)) + 1e-9
        pad = np.zeros(n, dtype=np.float32)
        pad[:m] = ir
        return pad

    wet = np.zeros((n, 2), dtype=np.float32)
    for ch, seed in ((0, 71), (1, 137)):
        ir = make_ir(seed)
        wet[:, ch] = np.fft.irfft(np.fft.rfft(send[:, ch], n) * np.fft.rfft(ir, n), n)

    mix = drums + music + wet * 0.85

    def master_eq(x):
        spec = np.fft.rfft(x, n)
        f = np.fft.rfftfreq(n, 1.0 / SR)
        hp = f / np.sqrt(f * f + 32.0 * 32.0)
        lowmid = 1.0 - 0.16 * np.exp(-0.5 * (np.log2(np.maximum(f, 1.0) / 300.0) / 0.75) ** 2)
        presence = 1.0 + 0.20 * np.exp(-0.5 * (np.log2(np.maximum(f, 1.0) / 4200.0) / 0.85) ** 2)
        top = 1.0 / np.sqrt(1.0 + (f / 15500.0) ** 4)
        return np.fft.irfft(spec * hp * lowmid * presence * top, n).astype(np.float32)

    mix = np.stack([master_eq(mix[:, 0]), master_eq(mix[:, 1])], axis=1)

    limit = int(span * SR)
    audio = mix[:limit].copy()
    extra = min(n - limit, limit)
    audio[:extra] += mix[limit:limit + extra] * 0.85

    rms = float(np.sqrt(np.mean(audio ** 2)))
    audio *= 0.075 / max(rms, 1e-6)
    audio = np.tanh(audio * 1.15) / 1.15
    peak = float(np.abs(audio).max())
    if peak > 0.56:
        audio *= 0.56 / peak
    return (audio * 32767).astype('<i2')


def write_mp3(audio, path, bitrate=64):
    import lameenc
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(bitrate)
    encoder.set_in_sample_rate(SR)
    encoder.set_channels(2)
    encoder.set_quality(2)
    data = encoder.encode(np.ascontiguousarray(audio, dtype='<i2').tobytes())
    data += encoder.flush()
    path.write_bytes(data)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--only', choices=['battle', 'action'], help='render a single track')
    args=parser.parse_args()
    folder=pathlib.Path('public/audio')
    folder.mkdir(parents=True,exist_ok=True)
    for style, name in [('battle','overwatch'),('action','iron-assault')]:
        if args.only and args.only != style:
            continue
        audio = render(True) if style == 'battle' else render_action()
        write_mp3(audio, folder/(name+'.mp3'))
        print(f'{name}.mp3 rendered')