import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, UserPlus, AlertCircle } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { InstructorSelect } from '../components/ui/InstructorSelect';
import { Card, CardHeader, CardContent } from '../components/ui/Card';
import { Turnstile } from '../components/ui/Turnstile';
import { useAuth } from '../context/AuthContext';
import { isTurnstileConfigured } from '../lib/turnstile';
import { registerSchemaForOrganization, type RegisterFormData } from '../lib/validation';
import { ORGANIZATION_ID } from '../lib/organization';
import { ACADEMY_BRAND } from '../branding/catalog';
import { getManzurCopy } from '../branding/manzurCopy';
import { useTranslation } from 'react-i18next';

const registrationSchema = registerSchemaForOrganization(ORGANIZATION_ID);

export default function Register() {
  const turnstileEnabled = isTurnstileConfigured();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileError, setTurnstileError] = useState<string | null>(null);
  const { register: registerUser, isLoading, error, clearError } = useAuth();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isManzur = ACADEMY_BRAND.id === 'manzur';
  const manzur = getManzurCopy(i18n.resolvedLanguage ?? i18n.language);

  // Only student role is allowed for public registration
  // Admin and instructor accounts must be created by administrators

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registrationSchema),
    defaultValues: {
      role: 'student', // Force student role by default
    },
  });

  const onSubmit = async (data: RegisterFormData) => {
    clearError();

    if (turnstileEnabled && !turnstileToken) {
      setTurnstileError(t('registerPage.captchaRequired', 'Completa la verificacion CAPTCHA para continuar.'));
      return;
    }

    setTurnstileError(null);
    const { confirmPassword, ...registerData } = data;
    void confirmPassword; // Acknowledge unused variable
    const success = await registerUser({
      ...registerData,
      turnstileToken: turnstileEnabled ? (turnstileToken ?? undefined) : undefined,
    });
    if (success) {
      navigate('/pending-approval');
    }
    setTurnstileToken(null);
  };

  return (
    <div className={isManzur
      ? "dark-page relative flex min-h-screen items-center justify-center overflow-hidden bg-[#050505] px-4 py-8 text-[#fefefe] sm:px-6 lg:px-8"
      : "min-h-screen flex items-center justify-center bg-gradient-to-br from-black via-red-900/20 to-black px-4 py-6 sm:px-6 lg:px-8"}>
      {isManzur && (
        <>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_80%_10%,rgba(227,18,25,.14),transparent_50%)]" />
          <div className="pointer-events-none absolute top-0 left-0 h-full w-full">
            <div className="absolute top-1/4 left-1/4 h-64 w-64 rounded-full bg-[#e31219]/10 blur-3xl" />
            <div className="absolute bottom-1/4 right-1/4 h-48 w-48 rounded-full bg-[#27272a]/15 blur-3xl" />
          </div>
        </>
      )}
      <Card className={isManzur
        ? "relative z-10 w-full max-w-sm sm:max-w-md lg:max-w-lg rounded-3xl border border-[#e31219]/35 bg-[#18181b]/95 shadow-2xl backdrop-blur-xl"
        : "w-full max-w-sm sm:max-w-md lg:max-w-lg backdrop-blur-xl bg-black/60 border border-red-500/30 shadow-2xl"}>
        <CardHeader className="text-center px-4 sm:px-6 py-6 sm:py-8">
          <div className={isManzur
            ? "mx-auto mb-4 h-20 w-20 rounded-2xl border border-[#e31219]/35 bg-[#050505] p-1 sm:mb-6"
            : "mx-auto w-16 h-16 sm:w-20 sm:h-20 bg-gradient-to-r from-red-600 to-red-800 rounded-full flex items-center justify-center mb-4 sm:mb-6 shadow-lg"}>
            {isManzur ? (
              <img
                src={ACADEMY_BRAND.iconUrl}
                alt={ACADEMY_BRAND.iconAlt}
                className="h-full w-full rounded-xl object-contain"
              />
            ) : (
              <UserPlus className="w-8 h-8 sm:w-10 sm:h-10 text-white" />
            )}
          </div>
          <h1 className={isManzur
            ? "text-2xl sm:text-3xl font-black tracking-[.12em] text-[#fefefe] mb-2 sm:mb-3"
            : "text-2xl sm:text-3xl lg:text-4xl font-black bg-gradient-to-r from-red-400 via-red-500 to-red-600 bg-clip-text text-transparent mb-2 sm:mb-3"}>
            {t('registerPage.title')}
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            {isManzur ? `${ACADEMY_BRAND.name} · ${manzur.tagline}` : t('registerPage.subtitle')}
          </p>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {error && (
              <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 flex-shrink-0" />
                <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
              </div>
            )}

            {turnstileError && (
              <div className="flex items-center gap-2 p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                <p className="text-sm text-amber-700 dark:text-amber-300">{turnstileError}</p>
              </div>
            )}

            <div>
              <Input
                {...register('name')}
                type="text"
                placeholder={t('registerPage.fullNamePlaceholder')}
                label={t('registerPage.fullName')}
                error={errors.name?.message}
                disabled={isLoading}
              />
            </div>

            <div>
              <Input
                {...register('email')}
                type="email"
                placeholder={t('registerPage.emailPlaceholder')}
                label={t('registerPage.emailAddress')}
                error={errors.email?.message}
                disabled={isLoading}
              />
            </div>

            {/* Role is fixed to 'student' for public registration - hidden field */}
            <input type="hidden" {...register('role')} value="student" />

            {/* HAMARR requires an instructor. Manzur lets administrators approve unassigned students. */}
            <div>
              <InstructorSelect
                {...register('instructorId')}
                label={t('registerPage.selectInstructor')}
                error={errors.instructorId?.message}
                disabled={isLoading}
              />
              {ORGANIZATION_ID === 'manzur' && (
                <p className="mt-2 text-sm text-gray-400">
                  {t('registerPage.instructorOptionalManzur', 'El instructor es opcional. Si no seleccionas uno, la administración de Manzur revisará tu solicitud.')}
                </p>
              )}
            </div>
            <div>
              <Input
                {...register('password')}
                type={showPassword ? 'text' : 'password'}
                placeholder={t('registerPage.passwordPlaceholder')}
                label={t('registerPage.password')}
                error={errors.password?.message}
                disabled={isLoading}
                rightIcon={
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="p-1 rounded-md text-gray-400 hover:text-red-400 focus:outline-none focus:ring-1 focus:ring-red-500/50 transition-colors duration-200"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                }
              />
            </div>

            <div>
              <Input
                {...register('confirmPassword')}
                type={showConfirmPassword ? 'text' : 'password'}
                placeholder={t('registerPage.confirmPasswordPlaceholder')}
                label={t('registerPage.confirmPassword')}
                error={errors.confirmPassword?.message}
                disabled={isLoading}
                rightIcon={
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="p-1 rounded-md text-gray-400 hover:text-red-400 focus:outline-none focus:ring-1 focus:ring-red-500/50 transition-colors duration-200"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                }
              />
            </div>

            {turnstileEnabled ? (
              <Turnstile
                onVerify={(token) => {
                  setTurnstileToken(token);
                  setTurnstileError(null);
                }}
                onExpire={() => {
                  setTurnstileToken(null);
                  setTurnstileError(t('registerPage.captchaExpired', 'La verificacion CAPTCHA expiro. Intentalo de nuevo.'));
                }}
                onError={() => {
                  setTurnstileToken(null);
                  setTurnstileError(t('registerPage.captchaRetry', 'No se pudo validar el CAPTCHA. Intentalo de nuevo.'));
                }}
                theme="dark"
                className="flex justify-center"
              />
            ) : null}

            <Button
              type="submit"
              className={isManzur
                ? "w-full rounded-xl bg-[#c51626] font-bold text-[#fefefe] transition hover:bg-[#970d1a]"
                : "w-full"}
              disabled={isLoading}
              isLoading={isLoading}
            >
              {isLoading ? t('registerPage.creatingAccount') : t('registerPage.title')}
            </Button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-gray-600 dark:text-gray-400">
              {t('registerPage.alreadyHaveAccount')}{' '}
              <Link
                to="/login"
                className={isManzur
                  ? "font-semibold text-[#eac889] underline underline-offset-4 hover:text-white"
                  : "text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-medium"}
              >
                {t('registerPage.signIn')}
              </Link>
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}