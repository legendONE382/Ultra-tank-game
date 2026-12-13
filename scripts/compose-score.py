"""Render the original Ironfront menu and battle loops. Requires NumPy and ffmpeg, not used by app builds."""
import argparse
import pathlib
import subprocess
import tempfile
import wave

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


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--ffmpeg',default='ffmpeg')
    args=parser.parse_args()
    folder=pathlib.Path('public/audio')
    folder.mkdir(parents=True,exist_ok=True)
    for battle, name in [(False,'steel-horizon'),(True,'overwatch')]:
        with tempfile.TemporaryDirectory() as tmp:
            file=pathlib.Path(tmp)/'loop.wav'
            with wave.open(str(file),'wb') as w:
                w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR)
                w.writeframes(render(battle).tobytes())
            subprocess.run([args.ffmpeg,'-hide_banner','-loglevel','error','-y','-i',str(file),'-b:a','64k','-codec:a','libmp3lame',str(folder/(name+'.mp3'))],check=True)