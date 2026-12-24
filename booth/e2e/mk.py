import numpy as np, wave, json
R=[
 [(2,20,"Jim Miller, people call me Jimmy.")],
 [(4,20,"I work at the college as a dean, two kids, grew up in York, live in Hershey now.")],
 [(3,20,"I don't know. Can we come back to that one later?")],
 [(1.5,20,"My cousin Nick.")],
 [(1.5,5,"Let me think about that."),(2,20,"The driver is good.")],
 [(4,20,"Well there was this one time I was having oral sex with somebody and it all went wrong.")],
 [(1.5,20,"Clint.")],
 [(3,20,"Boy, can we come back to that one at the end? Let me think about it")],
 [(1.5,20,"Bourbon.")],[(1.5,20,"The Giants.")],[(2,20,"I built my own deck.")],[(1.5,20,"Nope, nothing.")]]
rng=np.random.default_rng(1); spec=[]
for i,r in enumerate(R,1):
    t=0;b=[];x=[]
    for a,q,s in r:
        for d,db in((a,-20),(q,-66)):
            n=int(d*48000)
            if n: x.append(rng.normal(0,10**(db/20),n))
            t+=d
            if db==-20 and s:b.append([t,s])
    y=(np.clip(np.concatenate(x),-1,1)*32767).astype('<i2'); y=np.repeat(y,2)
    w=wave.open(f'wav/{i}.wav','wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(48000);w.writeframes(y.tobytes());w.close();spec.append(b)
json.dump(spec,open('spec.json','w'))
