import React from 'react';
import { Icon } from '../components/common/Icon';

interface PrivacyPolicyPageProps {
  onNavigate: (path: string) => void;
}

export const PrivacyPolicyPage: React.FC<PrivacyPolicyPageProps> = ({ onNavigate }) => {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-hps-muted">
        <button onClick={() => onNavigate('/')} className="hover:text-hps-text flex items-center gap-1">
          <Icon name="Home" size={13} />
          <span>Home</span>
        </button>
        <Icon name="ChevronRight" size={12} className="opacity-40" />
        <span className="font-semibold text-hps-text">Privacy Policy</span>
      </nav>

      {/* Header */}
      <div className="pb-6 border-b border-hps-border">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-hps-text tracking-tight flex items-center gap-2.5">
          <Icon name="Lock" size={28} className="text-emerald-500" />
          <span>Privacy & Security Policy</span>
        </h1>
        <p className="text-xs text-hps-muted mt-1">
          Last updated: October 2026 • Effective immediately
        </p>
      </div>

      {/* Policy Sections */}
      <div className="space-y-6 text-xs text-hps-muted leading-relaxed">
        <div className="p-6 rounded-2xl border border-hps-border bg-hps-surface shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-hps-text flex items-center gap-2">
            <Icon name="CheckCircle2" size={16} className="text-emerald-500" />
            <span>1. Client-Side Tool & File Execution</span>
          </h2>
          <p>
            <strong>All calculators, PDF/Word/PowerPoint conversions, and image editors execute locally in your browser</strong> using JavaScript, pdfjs-dist, JSZip, docx, jsPDF, PptxGenJS, and HTML5 Canvas APIs.
          </p>
          <p>
            Files you select in the document converters, Background Colour Changer, Image Resizer, or Passport Photo Maker stay inside your browser memory and are not uploaded to remote conversion servers.
          </p>
        </div>

        <div className="p-6 rounded-2xl border border-hps-border bg-hps-surface shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-hps-text flex items-center gap-2">
            <Icon name="Server" size={16} className="text-hps-primary" />
            <span>2. Optional Server Features (Accounts, Feedback & AI Assistant)</span>
          </h2>
          <p>
            If you choose to create an optional <code className="font-mono text-hps-text">harshit.hub</code> account, request a password reset, save workspace notes, submit visitor feedback, or send text prompts to the AI Assistant, those specific requests are sent to our backend API endpoints (<code className="font-mono text-hps-text">/api/*</code>).
          </p>
          <p>
            Account passwords are salted and hashed server-side using <code className="font-mono text-hps-text">scrypt</code>, and uploaded files attached inside the AI Assistant drawer for PDF/image conversion are processed locally in your browser.
          </p>
        </div>

        <div className="p-6 rounded-2xl border border-hps-border bg-hps-surface shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-hps-text flex items-center gap-2">
            <Icon name="Trash2" size={16} className="text-emerald-500" />
            <span>3. Automatic Resource Cleanup</span>
          </h2>
          <p>
            Converted documents and rendered images use temporary <code className="font-mono text-hps-text">blob:</code> URLs in browser memory that are revoked when you clear the workspace or close your browser tab.
          </p>
        </div>

        <div className="p-6 rounded-2xl border border-hps-border bg-hps-surface shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-hps-text flex items-center gap-2">
            <Icon name="Shield" size={16} className="text-emerald-500" />
            <span>4. Cryptographic Password Security</span>
          </h2>
          <p>
            Our Password Generator relies exclusively on the browser&apos;s native <code className="font-mono text-hps-text">crypto.getRandomValues</code> API. Generated passwords are never transmitted over the network unless you explicitly click Save to your account workspace.
          </p>
        </div>

        <div className="p-6 rounded-2xl border border-hps-border bg-hps-surface shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-hps-text flex items-center gap-2">
            <Icon name="EyeOff" size={16} className="text-emerald-500" />
            <span>5. Zero Advertisements & Tracking</span>
          </h2>
          <p>
            HPS Tools does not use third-party advertising cookies, fingerprinting scripts, behavioral trackers, or marketing analytics. Local preferences (theme and pinned tools) stay in browser <code className="font-mono text-hps-text">localStorage</code>.
          </p>
        </div>
      </div>
    </div>
  );
};
