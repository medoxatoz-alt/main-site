import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy | MedoxAtoZ',
  description: 'Learn how MedoxAtoZ collects, uses, retains, and protects your personal information.',
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-white pb-24">
      <div className="max-w-3xl mx-auto px-6 pt-16 sm:pt-24">
        <div className="mb-12">
          <Link href="/" className="inline-flex items-center text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-8">
            <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Back to MedoxAtoZ
          </Link>
          <h1 className="text-4xl font-bold text-gray-900 tracking-tight mb-3">Privacy Policy</h1>
          <p className="text-gray-500">Effective Date: June 2026</p>
        </div>

        <div className="prose prose-gray max-w-none text-gray-600">
          <div className="mb-8">
            <h2 className="text-xl font-semibold text-gray-900 mt-10 mb-4">1. Information We Collect</h2>
            <p className="leading-relaxed mb-4">
              MedoxAtoZ (operated by SREE SAI LAKSHMI GANAPATHI TRADERS) collects personal information you provide when you register, place an order, apply as a seller, or contact support. This includes your name, email address, phone number, delivery addresses, and—for sellers—business and GST/PAN details.
            </p>
          </div>

          <div className="mb-8">
            <h2 className="text-xl font-semibold text-gray-900 mt-10 mb-4">2. Device Permissions (Location &amp; Camera)</h2>
            <ul className="list-disc pl-5 space-y-2 mb-4">
              <li><strong>Location (optional):</strong> Used only when you tap location autofill to detect your delivery city, state, and pincode at checkout or in your address book.</li>
              <li><strong>Camera &amp; Photos (optional):</strong> Used only when you choose to upload product images (sellers) or attach supporting documents.</li>
            </ul>
          </div>

          <div className="mb-8">
            <h2 className="text-xl font-semibold text-gray-900 mt-10 mb-4">3. Third-Party Service Providers</h2>
            <p className="leading-relaxed mb-4">
              We do not sell your personal data. We share only the minimum data necessary with essential infrastructure partners:
            </p>
            <ul className="list-disc pl-5 space-y-2 mb-4">
              <li><strong>Firebase (Google):</strong> Authentication (email/password and phone OTP) and file storage for product media and invoices.</li>
              <li><strong>Cashfree Payments:</strong> Payment processing and refund reconciliation. MedoxAtoZ does not store full card numbers or UPI PINs.</li>
              <li><strong>Shiprocket:</strong> Order fulfillment, shipping label generation, and live shipment tracking.</li>
            </ul>
          </div>

          <div className="mb-8">
            <h2 className="text-xl font-semibold text-gray-900 mt-10 mb-4">4. Account Deletion &amp; Data Retention</h2>
            <p className="leading-relaxed mb-4">
              You can delete your account directly from inside the app or website under <strong>Account → Delete account</strong>, or by emailing <a href="mailto:support@medoxatoz.com" className="text-blue-600 hover:underline">support@medoxatoz.com</a>. Upon deletion:
            </p>
            <ul className="list-disc pl-5 space-y-2 mb-4">
              <li>Your profile, login credentials, saved addresses, cart, and wishlist are deleted or anonymized, and active sessions are revoked.</li>
              <li>Any in-progress orders or pending refunds continue to completion.</li>
              <li>Historical order, GST invoice, refund, and seller settlement records are retained as required by applicable tax and commercial laws.</li>
            </ul>
          </div>

          <div className="mb-8">
            <h2 className="text-xl font-semibold text-gray-900 mt-10 mb-4">5. Cookies &amp; Security</h2>
            <p className="leading-relaxed mb-4">
              We use essential session storage and cookies to maintain your login state and cart. We implement HTTPS encryption, Firebase Authentication, and signed JWT sessions to protect your account.
            </p>
          </div>

          <div className="mb-8">
            <h2 className="text-xl font-semibold text-gray-900 mt-10 mb-4">6. Contact Support</h2>
            <p className="leading-relaxed mb-4">
              For privacy or account inquiries, contact us at <a href="mailto:support@medoxatoz.com" className="text-blue-600 hover:underline">support@medoxatoz.com</a> or <a href="tel:+917997015525" className="text-blue-600 hover:underline">+91 79970 15525</a>.
            </p>
          </div>
        </div>

        <div className="border-t border-gray-200 mt-16 pt-8 flex gap-6 text-sm font-medium">
          <Link href="/terms" className="text-gray-500 hover:text-gray-900 transition-colors">Terms &amp; Conditions</Link>
          <Link href="/refund-policy" className="text-gray-500 hover:text-gray-900 transition-colors">Refund Policy</Link>
          <Link href="/shipping-policy" className="text-gray-500 hover:text-gray-900 transition-colors">Shipping Policy</Link>
        </div>
      </div>
    </main>
  );
}
