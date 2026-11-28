// Local-only light override for boss moments: dims, tints or switches off the lights this client draws, then puts them back.
// Touches no Foundry globals and no documents; the caller injects the source list and the lighting refresh.
const WARM=[255,176,96];
const isWarm=c=>c[0]===WARM[0]&&c[1]===WARM[1]&&c[2]===WARM[2];
const gone=s=>!s||s.destroyed||s._destroyed||!s.data;
export function createLightOverride({sources,refresh}){
    let base=new WeakMap();
    let seen=[];
    const live=()=>{
        const out=[];
        for(const s of sources()||[]){if(s&&s.active&&s.constructor?.name!=='GlobalLightSource'&&!gone(s))out.push(s);}
        return out;
    };
    return {
        // fn(i, source) -> {mul, color, out}; color is the model's final blended RGB, WARM meaning "no tint".
        apply(fn){
            live().forEach((s,i)=>{
                // The first time a source is seen we keep its real values; Foundry re-creates sources on light edits, so a new object is a new snapshot.
                if(!base.has(s)){base.set(s,{alpha:s.data.alpha,luminosity:s.data.luminosity,color:s.data.color});seen.push(s);}
                const b=base.get(s);
                const {mul,color,out}=fn(i,s)||{};
                s.data.alpha=b.alpha*(mul??1);
                s.data.luminosity=out?0:b.luminosity;
                s.data.color=(!color||isWarm(color))?b.color:((color[0]<<16)|(color[1]<<8)|color[2]);
                s.refresh?.();
            });
            refresh();
        },
        // Writes alpha, luminosity and color back; sources that vanished or were destroyed are simply dropped.
        restore(){
            for(const s of seen){
                const b=base.get(s);
                if(!b||gone(s))continue;
                s.data.alpha=b.alpha;s.data.luminosity=b.luminosity;s.data.color=b.color;
                s.refresh?.();
            }
            base=new WeakMap();seen=[];
            refresh();
        },
        // A light the GM edited mid-moment: its snapshot is stale, so it is dropped without writing (a later restore must not
        // put the old values back). With no source, every snapshot goes.
        forget(source){
            if(source===undefined){base=new WeakMap();seen=[];return;}
            base.delete(source);seen=seen.filter(s=>s!==source);
        }
    };
}
