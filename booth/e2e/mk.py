import numpy as np, wave, json
R=[
 [(2,20,"Dave Miller, people call me Moose.")],
 [(2,5,"I sell insurance and"),(3,20,"I've got two kids at home with my wife out in Hershey.")],
 [(1.5,20,"Two boys.")],
 [(0,20,"")],[(0,20,"")],
 [(1.5,30,"It was, um")],[(1.5,20,"the driver.")],
 [(2,20,"I put a cart in the pond.")],
 [(2,20,"And then the cart sank.")],
 [(0,30,"")],
 [(9,20,"I won a ham.")],
 [(1.5,20,"Bud Light.")],[(1.5,20,"The Eagles.")],[(1.5,20,"My cousin Nick.")],[(1.5,20,"Leave my divorce alone.")]]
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
