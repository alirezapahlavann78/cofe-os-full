'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Store,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { sessionApi, selectionKey } from '@/lib/api/client';
import { AuthFrame } from './AuthFrame';

const login = z.object({
  email: z.string().trim().email('ایمیل معتبر وارد کنید.').max(254, 'ایمیل بیش از حد طولانی است.'),
  password: z.string().min(1, 'رمز عبور را وارد کنید.'),
});
const registration = login.extend({
  name: z.string().trim().min(2, 'نام و نام خانوادگی را وارد کنید.').max(100, 'نام بیش از حد طولانی است.'),
  cafeName: z.string().trim().min(2, 'نام کافه را وارد کنید.').max(100, 'نام کافه بیش از حد طولانی است.'),
  password: z
    .string()
    .min(8, 'رمز عبور باید حداقل ۸ نویسه باشد.')
    .regex(/\S/, 'رمز عبور نمی‌تواند فقط فاصله باشد.')
    .refine((s) => new TextEncoder().encode(s).length <= 72, 'رمز عبور نباید بیشتر از ۷۲ بایت باشد.'),
});
type Fields = z.infer<typeof registration>;
export function AuthForm({ signup = false }: { signup?: boolean }) {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Fields>({ resolver: zodResolver(signup ? registration : login) });
  const submit = handleSubmit(async (data) => {
    setError('');
    try {
      const { user } = await (signup ? sessionApi.register(data) : sessionApi.login(data));
      sessionStorage.removeItem(selectionKey);
      router.replace(user.memberships.length === 1 ? '/dashboard' : '/select-cafe');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'درخواست انجام نشد.');
    }
  });
  function field(
    id: keyof Fields,
    label: string,
    placeholder: string,
    Icon: LucideIcon,
    autoComplete: string,
  ) {
    const password = id === 'password';
    return (
      <div className="auth-field">
        <label htmlFor={id}>{label}</label>
        <div className="auth-input" data-invalid={!!errors[id]}>
          <Icon size={19} aria-hidden />
          <input
            id={id}
            {...register(id)}
            type={password && !visible ? 'password' : id === 'email' ? 'email' : 'text'}
            autoComplete={autoComplete}
            dir={password || id === 'email' ? 'ltr' : 'rtl'}
            placeholder={placeholder}
            aria-invalid={!!errors[id]}
            aria-describedby={errors[id] ? `${id}-error` : undefined}
          />
          {password && (
            <button
              type="button"
              aria-label={visible ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور'}
              onClick={() => setVisible((v) => !v)}
            >
              {visible ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          )}
        </div>
        {errors[id] && (
          <small id={`${id}-error`} role="alert">
            {errors[id]?.message}
          </small>
        )}
      </div>
    );
  }
  return (
    <AuthFrame>
      <h1>{signup ? 'ساخت حساب کاربری' : 'ورود به پنل کافه'}</h1>
      <p>
        {signup
          ? 'برای شروع، مشخصات خود و کافه‌تان را وارد کنید.'
          : 'خوش برگشتید! برای ورود، اطلاعات حساب خود را وارد کنید.'}
      </p>
      <form onSubmit={submit} noValidate>
        {signup && (
          <div className="auth-names">
            {field('name', 'نام و نام خانوادگی', 'نام کامل شما', UserRound, 'name')}
            {field('cafeName', 'نام کافه', 'نام کافه شما', Store, 'organization')}
          </div>
        )}
        {field('email', 'ایمیل', 'ایمیل خود را وارد کنید', Mail, 'email')}
        {field(
          'password',
          'رمز عبور',
          signup ? 'حداقل ۸ نویسه' : 'رمز عبور خود را وارد کنید',
          LockKeyhole,
          signup ? 'new-password' : 'current-password',
        )}
        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
        <button className="auth-primary" disabled={isSubmitting} type="submit">
          {isSubmitting ? (
            <>
              <LoaderCircle size={19} className="animate-spin" />
              لطفاً صبر کنید…
            </>
          ) : (
            <>
              {signup ? 'ثبت‌نام و ساخت کافه' : 'ورود به پنل'}
              <ArrowLeft size={19} />
            </>
          )}
        </button>
      </form>
      <div className="auth-switch">
        {signup ? 'قبلاً ثبت‌نام کرده‌اید؟' : 'حساب کاربری ندارید؟'}{' '}
        <Link href={signup ? '/login' : '/register'}>{signup ? 'وارد شوید' : 'ثبت‌نام کنید'}</Link>
      </div>
    </AuthFrame>
  );
}
