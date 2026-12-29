import { useEffect, useState } from 'react';
import { CreditCard } from 'lucide-react';
import AppLayout from '../../components/AppLayout/AppLayout';
import ContentPageHeader from '../../components/ContentPageHeader/ContentPageHeader';
import Spinner from '../../components/Spinner/Spinner';
import Toast from '../../components/Toast/Toast';
import { getCurrentUser } from '../../api/authApi';
import {
  getPaymentHistory,
  renewSubscription,
  startCheckout,
  type PaymentRecord,
} from '../../api/subscriptionApi';
import { PLANS, PLAN_ORDER, type PlanId } from '../../constants/plans';
import useSubscription from '../../hooks/useSubscription';
import CurrentPlanCard from './components/CurrentPlanCard';
import PlanGrid from './components/PlanGrid';
import PlanChangeModal from './components/PlanChangeModal';
import PaymentHistoryCard from './components/PaymentHistoryCard';

function PlansPage() {
  const currentUser = getCurrentUser();
  const {
    loading,
    subscription,
    plan,
    usage,
    remainingDays,
    isExpired,
    refresh,
  } = useSubscription();

  const [pendingPlanId, setPendingPlanId] = useState<PlanId | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'danger' | 'warning';
  } | null>(null);

  const pendingPlan = pendingPlanId ? PLANS[pendingPlanId] : null;

  const hasActivePaidPlan =
    !!subscription && !isExpired && PLANS[subscription.planId].price > 0;

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [paymentsRefreshKey, setPaymentsRefreshKey] = useState(0);

  useEffect(() => {
    if (!currentUser || currentUser.role !== 'Instructor') return;
    let cancelled = false;
    getPaymentHistory()
      .then((data) => {
        if (!cancelled) setPayments(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, paymentsRefreshKey]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    if (!payment) return;

    if (payment === 'success') {
      setToast({ message: 'پرداخت با موفقیت انجام شد', tone: 'success' });
      refresh();
      setPaymentsRefreshKey((key) => key + 1);
    } else if (payment === 'failed') {
      setToast({
        message: 'پرداخت ناموفق بود یا لغو شد',
        tone: 'danger',
      });
    } else if (payment === 'pending') {
      // An unknown payment outcome remains pending until provider verification succeeds.
      setToast({
        message:
          'نتیجه‌ی پرداخت هنوز تایید نشده. اگه مبلغ از حسابت کسر شده، چند دقیقه بعد دوباره سر بزن یا با پشتیبانی تماس بگیر',
        tone: 'warning',
      });
    } else if (payment === 'manual_review') {
      setToast({
        message:
          'پرداخت شما تأیید شد، اما به‌دلیل فعال بودن پلن بالاتر، اشتراک جدید فعال نشد. پرداخت برای بررسی مدیر ثبت شد؛ لطفاً دوباره پرداخت نکنید.',
        tone: 'warning',
      });
      setPaymentsRefreshKey((key) => key + 1);
    }

    params.delete('payment');
    const newSearch = params.toString();
    window.history.replaceState(
      {},
      '',
      window.location.pathname + (newSearch ? `?${newSearch}` : '')
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clear restored loading state when returning from the payment gateway through the back-forward cache.
  useEffect(() => {
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        setActionLoading(false);
        setPendingPlanId(null);
      }
    }
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  async function handleRenew() {
    if (!currentUser || !subscription) return;
    setActionLoading(true);
    let redirecting = false;
    try {
      if (PLANS[subscription.planId].price === 0) {
        await renewSubscription(currentUser.id);
        setToast({ message: 'اشتراک با موفقیت تمدید شد', tone: 'success' });
        refresh();
      } else {
        const result = await startCheckout(subscription.planId);
        if (!result.free) {
          redirecting = true;
          window.location.href = result.paymentUrl;
          return;
        }
        refresh();
      }
    } catch {
      setToast({ message: 'تمدید اشتراک با خطا مواجه شد', tone: 'danger' });
    } finally {
      if (!redirecting) setActionLoading(false);
    }
  }

  function handleCardSelect(planId: PlanId) {
    if (subscription && planId === subscription.planId) {
      if (isExpired) handleRenew();
      return;
    }
    if (
      hasActivePaidPlan &&
      subscription &&
      PLAN_ORDER.indexOf(planId) < PLAN_ORDER.indexOf(subscription.planId)
    ) {
      return;
    }
    setPendingPlanId(planId);
  }

  async function confirmPlanChange() {
    if (!currentUser || !pendingPlanId) return;
    setActionLoading(true);
    let redirecting = false;
    try {
      const result = await startCheckout(pendingPlanId);
      if (!result.free) {
        redirecting = true;
        window.location.href = result.paymentUrl;
        return;
      }
      setToast({
        message: `پلن با موفقیت به «${PLANS[pendingPlanId].name}» تغییر کرد`,
        tone: 'success',
      });
      refresh();
    } catch {
      setToast({ message: 'تغییر پلن با خطا مواجه شد', tone: 'danger' });
    } finally {
      if (!redirecting) {
        setActionLoading(false);
        setPendingPlanId(null);
      }
    }
  }

  return (
    <AppLayout title="پکیج من">
      <div className="glass-plans-page mx-auto w-full max-w-6xl space-y-5">
      {toast && (
        <Toast
          message={toast.message}
          tone={toast.tone}
          onDismiss={() => setToast(null)}
        />
      )}

      <PlanChangeModal
        plan={pendingPlan}
        hasActivePaidPlan={hasActivePaidPlan}
        actionLoading={actionLoading}
        onClose={() => setPendingPlanId(null)}
        onConfirm={confirmPlanChange}
      />

      <ContentPageHeader
        icon={CreditCard}
        eyebrow="اشتراک و دسترسی"
        title="پکیج من"
        description="وضعیت اشتراک، امکانات فعال و سوابق پرداخت خود را مشاهده و مدیریت کنید."
      />

      {loading ? (
        <Spinner />
      ) : (
        <>
          <CurrentPlanCard
            subscription={subscription}
            plan={plan}
            usage={usage}
            remainingDays={remainingDays}
            isExpired={isExpired}
            actionLoading={actionLoading}
            onRenew={handleRenew}
          />

          <PlanGrid
            subscription={subscription}
            isExpired={isExpired}
            actionLoading={actionLoading}
            onSelect={handleCardSelect}
          />

          <PaymentHistoryCard payments={payments} />
        </>
      )}
      </div>
    </AppLayout>
  );
}

export default PlansPage;
