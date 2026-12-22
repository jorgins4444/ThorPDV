import { totemFont } from '@/lib/totem/font';
import { Manager } from './manager';

export default function Page() {
  return <div className={totemFont.variable}><Manager /></div>;
}
