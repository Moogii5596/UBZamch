import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { useSocial } from '../lib/social-context';
import { Field, btnPrimary, cardCls } from './ui';

/** Утас + 4 оронтой PIN-ээр нэвтрэх / шинээр бүртгүүлэх. */
export function AuthCard({ title = 'Нэвтрэх', reason }: { title?: string; reason?: string }) {
  const { signIn, notify } = useSocial();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [name, setName] = useState('');
  const [needName, setNeedName] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const valid = phone.length === 8 && pin.length === 4 && (!needName || name.trim().length >= 2);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const res = await signIn(phone, pin, needName ? name : '');
    setBusy(false);
    if (res.ok) {
      notify(res.created ? 'Бүртгэл үүслээ. Тавтай морил!' : 'Амжилттай нэвтэрлээ');
    } else if (res.code === 'need_name') {
      setNeedName(true);
      setError(null);
    } else {
      setError(res.error);
    }
  }

  return (
    <form onSubmit={submit} className={`${cardCls} space-y-3`}>
      <div>
        <h2 className="text-base font-bold text-white">{title}</h2>
        <p className="text-sm text-slate-400">
          {reason ?? 'Утасны дугаар, 4 оронтой PIN кодоо оруулна уу. Шинэ дугаар бол шууд бүртгэнэ.'}
        </p>
      </div>
      <Field
        label="Утасны дугаар"
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        placeholder="8 оронтой дугаар"
        value={phone}
        onChange={(e) => {
          setPhone(e.target.value.replace(/\D/g, '').slice(0, 8));
          setNeedName(false);
        }}
      />
      <Field
        label="PIN код"
        type="password"
        inputMode="numeric"
        autoComplete="current-password"
        placeholder="4 оронтой тоо"
        value={pin}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
      />
      {needName && (
        <Field
          label="Таны нэр"
          autoComplete="name"
          placeholder="Жишээ: Бат-Эрдэнэ"
          hint="Шинэ дугаар байна. Нэрээ оруулаад бүртгүүлнэ үү — оруулсан PIN таны нууц код болно."
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
        />
      )}
      {error && (
        <p role="alert" className="whitespace-pre-line break-words text-sm font-semibold text-alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={!valid || busy} className={`${btnPrimary} w-full`}>
        <LogIn size={20} aria-hidden />
        {busy ? 'Түр хүлээнэ үү…' : needName ? 'Бүртгүүлэх' : 'Нэвтрэх'}
      </button>
    </form>
  );
}
