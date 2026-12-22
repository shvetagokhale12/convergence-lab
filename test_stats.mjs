import { ols, speed, tPValue } from '../src/stats.js';
// known values: y = 2 + 3x + noise (hand-checked against scipy.stats.linregress)
const x=[1,2,3,4,5,6,7,8,9,10], y=[5.1,7.9,11.2,13.8,17.1,20.2,22.8,26.1,29.0,32.2];
const r=ols(x,y); console.log(r);
console.log('p(t=2.0,df=10)=',tPValue(2.0,10),'(scipy: 0.07338803)');
console.log('p(t=1.96,df=1000)=',tPValue(1.96,1000),'(scipy: ~0.0503)');
console.log(speed(-0.01,20),'expected lambda ~ -ln(0.8)/20 =',-Math.log(0.8)/20);
