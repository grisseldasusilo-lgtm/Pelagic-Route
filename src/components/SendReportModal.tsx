import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  Mail,
  Send,
  X,
} from 'lucide-react';
import {
  CorridorPreset,
  OptimizationObjective,
  ReportKind,
  VesselProfile,
  VoyageComparison,
  WeatherScenarioConfig,
} from '../types/maritime';
import {
  DriveFileResult,
  TARGET_DRIVE_FOLDER_ID,
  getDriveFolderInfo,
  sendReportEmailViaGmail,
  uploadPdfToDriveFolder,
} from '../services/googleWorkspace';
import { ScenarioConditionAnalysis } from '../engine/physicsEngine';
import {
  ComparisonPdfRow,
  generateComparisonPdfReport,
  generateVoyagePdfReport,
  slugifyToken,
} from '../services/pdfReport';
import { generateTechnicalPdfReport } from '../services/technicalReportPdf';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SendReportModalProps {
  isOpen: boolean;
  reportKind: ReportKind;
  onClose: () => void;
  corridor: CorridorPreset;
  vessel: VesselProfile;
  shipTypeLabel: string;
  scenario: WeatherScenarioConfig;
  scenarioAnalysis: ScenarioConditionAnalysis;
  comparison: VoyageComparison;
  comparisonRows: ComparisonPdfRow[];
  objective: OptimizationObjective;
  stormIntensity: number;
  hullFoulingPct: number;
  recipientEmail: string;
  onChangeRecipientEmail: (email: string) => void;
  user: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  authError?: string | null;
  onGoogleSignIn: () => Promise<void>;
}

export const SendReportModal: React.FC<SendReportModalProps> = ({
  isOpen,
  reportKind,
  onClose,
  corridor,
  vessel,
  shipTypeLabel,
  scenario,
  scenarioAnalysis,
  comparison,
  comparisonRows,
  objective,
  stormIntensity,
  hullFoulingPct,
  recipientEmail,
  onChangeRecipientEmail,
  user,
  accessToken,
  isSigningIn,
  authError,
  onGoogleSignIn,
}) => {
  const defaultStamp = new Date().toISOString().slice(0, 10);
  const [fileName, setFileName] = useState(
    `Pelagic-Route_${slugifyToken(shipTypeLabel)}_${slugifyToken(scenario.label)}_${corridor.originCode}-${corridor.destCode}_${defaultStamp}.pdf`
  );
  const [uploadToDrive, setUploadToDrive] = useState(true);
  const [sendEmail, setSendEmail] = useState(true);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailNotes, setEmailNotes] = useState('');

  const [folderInfo, setFolderInfo] = useState<DriveFileResult | null>(null);
  const [folderCheckError, setFolderCheckError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendStatus, setSendStatus] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<DriveFileResult | null>(null);
  const [gmailSentId, setGmailSentId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const shipSlug = slugifyToken(shipTypeLabel);
    const scenSlug = slugifyToken(scenario.label);

    if (reportKind === 'technical') {
      setFileName(
        `Pelagic-Route_Technical-Report_${shipSlug}_${scenSlug}_${defaultStamp}.pdf`
      );
      setEmailSubject(
        `Pelagic Route Technical Documentation Report (${shipTypeLabel} · ${scenario.label})`
      );
      setEmailNotes(
        `Attached is the Technical Architecture & Engineering PDF documenting Pelagic Route:\n- Purpose, implemented features & file structure\n- Tech stack & unidirectional data flow\n- Hydrodynamic performance & fuel/CII formulas (units & assumptions)\n- Google Drive & Gmail OAuth integration (no secrets/keys included)\n- Key code snippets & known limitations\n\nActive Context (Simulated Data): ${shipTypeLabel} (${vessel.name}) under ${scenario.label} scenario.`
      );
    } else if (reportKind === 'comparison') {
      const uniqueShips = Array.from(
        new Set(comparisonRows.map((r) => slugifyToken(r.analysis.shipTypeLabel)))
      );
      const uniqueScens = Array.from(
        new Set(comparisonRows.map((r) => slugifyToken(r.scenario.label)))
      );
      setFileName(
        `Pelagic-Route_Comparison_${uniqueShips.join('-')}_${uniqueScens.join('-')}_${corridor.originCode}-${corridor.destCode}_${defaultStamp}.pdf`
      );
      setEmailSubject(
        `Multi-Ship & Weather Scenario Comparison Report (${comparisonRows.length} Combinations · ${corridor.originCode}-${corridor.destCode})`
      );
      setEmailNotes(
        `Attached is the Multi-Combination Weather Performance Comparison PDF covering ${comparisonRows.length} selected Ship Type × Weather Scenario configurations on ${corridor.originName} -> ${corridor.destName}.\n\nAll preset defaults and weather scenarios are labeled as Simulated Data.`
      );
    } else {
      setFileName(
        `Pelagic-Route_${shipSlug}_${scenSlug}_${corridor.originCode}-${corridor.destCode}_${defaultStamp}.pdf`
      );
      setEmailSubject(
        `Voyage Performance Report: ${shipTypeLabel} · ${scenario.label} (${corridor.originCode}-${corridor.destCode})`
      );
      const currentSign = scenarioAnalysis.currentEffectKt >= 0 ? '+' : '';
      setEmailNotes(
        `Attached is the Weather Performance PDF report for ${shipTypeLabel} (${vessel.name}) under the ${scenario.label} weather scenario (${corridor.originName} -> ${corridor.destName}).\n\nSummary (Simulated Data Presets):\n- Ship Defaults: ${vessel.designSpeedKt} kt · ${vessel.typicalRpm} RPM · Calm Fuel ${vessel.typicalFuelMtDay.toFixed(1)} MT/day\n- Scenario Conditions: Wind ${scenario.windSpeedKt} kt · Wave Hs ${scenario.waveHeightM} m · Current ${scenario.currentKt} kt\n- Through-Water Speed Loss: -${scenarioAnalysis.speedLossKt} kt (-${scenarioAnalysis.speedLossPct}%) | Current effect: ${currentSign}${scenarioAnalysis.currentEffectKt.toFixed(1)} kt -> Effective SOG ${scenarioAnalysis.effectiveSogKt} kt @ ${scenarioAnalysis.effectiveRpm} RPM\n- Fuel Consumption: ${scenarioAnalysis.fuelRateMtDay.toFixed(1)} MT/day (Voyage Total ${comparison.optimized.totalFuelMt} MT)\n- Voyage Status: ${scenarioAnalysis.voyageStatus}`
      );
    }

    if (user?.email && !recipientEmail) {
      onChangeRecipientEmail(user.email);
    }

    setSendError(null);
    setSendStatus(null);
    setUploadedFile(null);
    setGmailSentId(null);
  }, [
    isOpen,
    reportKind,
    corridor,
    vessel,
    shipTypeLabel,
    scenario,
    scenarioAnalysis,
    comparison,
    comparisonRows,
    user?.email,
    defaultStamp,
    recipientEmail,
    onChangeRecipientEmail,
  ]);

  useEffect(() => {
    if (!isOpen || !accessToken) {
      setFolderInfo(null);
      setFolderCheckError(null);
      return;
    }
    let cancelled = false;
    getDriveFolderInfo(TARGET_DRIVE_FOLDER_ID, accessToken)
      .then((info) => {
        if (!cancelled) {
          setFolderInfo(info);
          setFolderCheckError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFolderInfo(null);
          setFolderCheckError(
            err instanceof Error ? err.message : 'Unable to verify Drive folder.'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, accessToken]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSending) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isSending, onClose]);

  if (!isOpen) return null;

  const buildActivePdf = () => {
    if (reportKind === 'technical') {
      return generateTechnicalPdfReport({
        shipTypeLabel,
        vessel,
        scenario,
      });
    }
    if (reportKind === 'comparison') {
      return generateComparisonPdfReport({
        corridor,
        rows: comparisonRows,
        objective,
        hullFoulingPct,
      });
    }
    return generateVoyagePdfReport({
      corridor,
      vessel,
      shipTypeLabel,
      scenario,
      scenarioAnalysis,
      comparison,
      objective,
      stormIntensity,
      hullFoulingPct,
    });
  };

  const handleDownloadLocalPdf = () => {
    const { blob, fileName: generatedName } = buildActivePdf();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.trim() || generatedName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmSend = async () => {
    if (!accessToken) {
      setSendError('Please sign in with Google first.');
      return;
    }
    if (!uploadToDrive && !sendEmail) {
      setSendError(
        'Select at least one destination (Google Drive upload or Gmail delivery).'
      );
      return;
    }
    if (sendEmail && !recipientEmail.trim()) {
      setSendError('Enter a recipient email address for Gmail delivery.');
      return;
    }

    setIsSending(true);
    setSendError(null);
    setUploadedFile(null);
    setGmailSentId(null);

    try {
      setSendStatus('Generating PDF document...');
      const finalFileName = fileName.trim().endsWith('.pdf')
        ? fileName.trim()
        : `${fileName.trim() || 'pelagic-report'}.pdf`;

      const { blob, bytes } = buildActivePdf();

      let driveResult: DriveFileResult | null = null;
      if (uploadToDrive) {
        setSendStatus(`Uploading ${finalFileName} to Google Drive folder...`);
        driveResult = await uploadPdfToDriveFolder({
          pdfBlob: blob,
          fileName: finalFileName,
          folderId: TARGET_DRIVE_FOLDER_ID,
          accessToken,
        });
        setUploadedFile(driveResult);
      }

      if (sendEmail) {
        setSendStatus(`Sending report email to ${recipientEmail.trim()} via Gmail...`);
        const fullBody = driveResult?.webViewLink
          ? `${emailNotes}\n\nGoogle Drive PDF Link: ${driveResult.webViewLink}`
          : emailNotes;
        const gmailRes = await sendReportEmailViaGmail({
          to: recipientEmail.trim(),
          subject: emailSubject.trim(),
          bodyText: fullBody,
          pdfBytes: bytes,
          fileName: finalFileName,
          accessToken,
        });
        setGmailSentId(gmailRes.id);
      }

      setSendStatus('Report delivered successfully.');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to send report.');
      setSendStatus(null);
    } finally {
      setIsSending(false);
    }
  };

  const modalHeading =
    reportKind === 'technical'
      ? 'Confirm & Send Technical Documentation PDF Report'
      : reportKind === 'comparison'
        ? `Confirm & Send Multi-Combination Comparison PDF (${comparisonRows.length})`
        : 'Confirm & Send Weather Performance PDF Report';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-report-title"
    >
      <div className="bg-[#0B111C] border border-slate-800 rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-[#080D16]">
          <div className="flex items-center gap-2.5">
            <FileText className="w-4 h-4 text-cyan-400" />
            <h2 id="send-report-title" className="text-sm font-semibold text-slate-100">
              {modalHeading}
            </h2>
          </div>
          <button
            type="button"
            disabled={isSending}
            onClick={onClose}
            aria-label="Close send report dialog"
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Google Auth Gate */}
          <div className="bg-[#070B12] border border-slate-800 rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-slate-200 font-medium">
                {accessToken && user
                  ? `Signed in as ${user.displayName || user.email}`
                  : 'Google Account Required for Drive & Gmail'}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {accessToken && user
                  ? `${user.email} · Ready to upload PDF and send via Gmail`
                  : 'Sign in with Google to authorize Drive folder upload and Gmail dispatch.'}
              </div>
            </div>
            {!accessToken ? (
              <GoogleSignInButton
                onClick={onGoogleSignIn}
                disabled={isSigningIn}
                label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
              />
            ) : (
              <span className="text-[11px] font-mono text-emerald-400">
                ● Connected
              </span>
            )}
          </div>

          {authError && !accessToken && (
            <div className="p-3 rounded border border-rose-500/40 bg-rose-500/10 text-rose-300">
              {authError}
            </div>
          )}

          {/* PDF File & Destination Summary */}
          <div className="space-y-3">
            <div>
              <label className="block text-slate-400 mb-1">
                PDF Filename (Includes Ship Type &amp; Scenario)
              </label>
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                className="w-full bg-[#070B12] border border-slate-800 rounded px-3 py-2 font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>

            {/* Drive Folder Target */}
            <div className="border border-slate-800 rounded-md p-3 bg-[#080D16] space-y-2">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={uploadToDrive}
                  onChange={(e) => setUploadToDrive(e.target.checked)}
                  className="accent-cyan-500 w-3.5 h-3.5"
                />
                <FolderOpen className="w-4 h-4 text-cyan-400" />
                <span className="font-medium text-slate-100">
                  Upload PDF to Google Drive Folder
                </span>
              </label>
              <div className="pl-6 text-[11px] text-slate-400 font-mono">
                Folder ID: {TARGET_DRIVE_FOLDER_ID}
                {folderInfo && (
                  <span className="text-emerald-400 ml-2">
                    ({folderInfo.name})
                  </span>
                )}
              </div>
              {folderCheckError && (
                <div className="pl-6 text-[11px] text-amber-300">
                  Folder check note: {folderCheckError}
                </div>
              )}
            </div>

            {/* Gmail Dispatch Target */}
            <div className="border border-slate-800 rounded-md p-3 bg-[#080D16] space-y-2.5">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                  className="accent-cyan-500 w-3.5 h-3.5"
                />
                <Mail className="w-4 h-4 text-cyan-400" />
                <span className="font-medium text-slate-100">
                  Send Email with PDF Attachment via Gmail API
                </span>
              </label>

              {sendEmail && (
                <div className="pl-6 space-y-2.5 pt-1">
                  <div>
                    <label className="block text-slate-400 mb-1">
                      Recipient Email (Shared Across All Reports)
                    </label>
                    <input
                      type="email"
                      placeholder="recipient@example.com"
                      value={recipientEmail}
                      onChange={(e) => onChangeRecipientEmail(e.target.value)}
                      className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Subject</label>
                    <input
                      type="text"
                      value={emailSubject}
                      onChange={(e) => setEmailSubject(e.target.value)}
                      className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Message Body</label>
                    <textarea
                      rows={3}
                      value={emailNotes}
                      onChange={(e) => setEmailNotes(e.target.value)}
                      className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Explicit Action Confirmation Notice */}
          <div className="p-3 rounded border border-slate-800 bg-[#070B12] text-[11px] text-slate-300 leading-relaxed">
            Confirming will generate{' '}
            <span className="font-mono text-cyan-300">{fileName}</span>
            {uploadToDrive
              ? `, upload it to Google Drive folder ${TARGET_DRIVE_FOLDER_ID}`
              : ''}
            {sendEmail && recipientEmail.trim()
              ? `, and send an email from your Gmail account to ${recipientEmail.trim()}`
              : ''}
            .
          </div>

          {/* Live Status / Result / Error */}
          {sendStatus && !sendError && (
            <div className="p-3 rounded border border-cyan-500/40 bg-cyan-500/10 text-cyan-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isSending ? (
                  <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                )}
                <span>{sendStatus}</span>
              </div>
              {uploadedFile?.webViewLink && (
                <a
                  href={uploadedFile.webViewLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 underline underline-offset-2 font-medium whitespace-nowrap"
                >
                  Open in Drive
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          {gmailSentId && (
            <div className="text-[11px] font-mono text-emerald-400">
              Gmail message dispatched (ID: {gmailSentId})
            </div>
          )}

          {sendError && (
            <div className="p-3 rounded border border-rose-500/40 bg-rose-500/10 text-rose-300">
              {sendError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-[#080D16] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleDownloadLocalPdf}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800/80 hover:bg-slate-800 rounded border border-slate-700 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            Download PDF Copy
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isSending}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 bg-slate-800/70 hover:bg-slate-800 rounded border border-slate-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSending || !accessToken}
              onClick={handleConfirmSend}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-500 hover:bg-cyan-400 rounded transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Confirm &amp; Send Report
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
