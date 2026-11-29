import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import type { Car, RentalFormData } from '../utils/cars';
import { FileText, ArrowLeft, Check, Eye, Upload } from 'lucide-react';
import useRentalHistoryStore from '../store/rentalHistoryStore';
import { toast } from 'react-toastify';
import DOMPurify from 'dompurify';

// Helper to format date as dd-mm-yyyy hh:mm for any ISO string
function formatDateTime(val: unknown): string {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) {
    const date = new Date(val);
    const pad = (n: number) => n.toString().padStart(2, '0');
    // Use local time to match the time entered in the form
    const day = pad(date.getDate());
    const month = pad(date.getMonth() + 1);
    const year = date.getFullYear();
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    return `${day}-${month}-${year} ${hours}:${minutes}`;
  }
  return String(val ?? '');
}

function RentalSummary() {
  const navigate = useNavigate();
  const location = useLocation();
  const { createRental, getTemplate } = useRentalHistoryStore(); 
  const [showPreview, setShowPreview] = useState<string | null>(null);
  const [templateHtml, setTemplateHtml] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [documentFiles, setDocumentFiles] = useState<{ driverLicense?: File; idCard?: File }>({});

  const locationState = location.state as { rentalSummary: RentalFormData; car: Car } | null;
  const [rentalData, setRentalData] = useState<RentalFormData | null>(locationState?.rentalSummary ?? null);
  const [car] = useState<Car | null>(locationState?.car ?? null);

  const handleFileUpload = (type: 'driverLicense' | 'idCard', file: File) => {
    setDocumentFiles((prev) => ({ ...prev, [type]: file }));
  };

  const handlePreview = (type: 'driverLicense' | 'idCard') => {
    const file = documentFiles[type];
    if (file) {
      // Revoke any existing object URL before creating a new one
      if (showPreview) URL.revokeObjectURL(showPreview);
      const url = URL.createObjectURL(file);
      setShowPreview(url);
    }
  };

  // Revoke object URL on unmount if a preview is still open
  useEffect(() => {
    return () => {
      if (showPreview) URL.revokeObjectURL(showPreview);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!rentalData || !car) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <p className="text-gray-500">No rental data found. Please fill the rental form first.</p>
        <button className="btn-primary" onClick={() => navigate('/rentals/new')}>Go to Rental Form</button>
      </div>
    );
  }
  const handleCreateRental = async () => {
    if (!documentFiles.driverLicense || !documentFiles.idCard) {
      toast.warn("Please upload both Driver's License and ID Card before proceeding.", { position: 'top-right' });
      return;
    }

    setLoading(true); // Start loading
    try {
      // Always generate the latest populated HTML template before sending
      let agreement = '';
      const template = await getTemplate();
      if (template && template.html) {
        agreement = populateTemplate(template.html, rentalData, car);
        setRentalData((prev) => prev ? { ...prev, rentalAgreement: agreement } : prev);
      }
      await createRental(
        { ...rentalData, rentalAgreement: agreement },
        documentFiles
      );
      navigate('/rentals');
    } catch (error: unknown) {
      console.error('Error creating rental:', error);
      const message = (error as any)?.response?.data?.message || (error as Error)?.message || 'Failed to create rental. Please try again.';
      toast.error(message, { position: 'top-right' });
    } finally {
      setLoading(false); // Stop loading
    }
  };

  // Utility to replace {{field}} in template with value from data objects
  function populateTemplate(template: string, rentalData: RentalFormData, car: Car | null) {
    if (!template) return '';
    return template.replace(/{{\s*([\w.]+)\s*}}/g, (_, key) => {
      // Support nested keys like client.firstName
      let value = key.split('.').reduce((obj: Record<string, unknown> | unknown, k: string) =>
        obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[k] : undefined,
        { ...rentalData, car } as Record<string, unknown>);
      // Format any ISO date string
      value = formatDateTime(value);
      // Sanitize ONLY the individual values, not the whole template
      if (typeof value === 'string') {
        // Limit length to prevent excessive content
        if (value.length > 500) {
          console.warn(`Value for ${key} is too long, truncating`);
          value = value.substring(0, 500) + '...';
        }
        // Strip any HTML tags from user input values to prevent XSS
        value = DOMPurify.sanitize(value, { 
          ALLOWED_TAGS: [], 
          ALLOWED_ATTR: [],
          KEEP_CONTENT: true 
        });
      }
      return value !== undefined && value !== null ? value : '';
    });
  }

  const handleViewAgreement = async () => {
    const template = await getTemplate();
    if (template && template.html) {
      // Optional: Basic template validation to ensure it's from your backend
      if (!template.html.includes('SABADAM CAR') || !template.html.includes('<style>')) {
        console.warn('Template appears to be modified or invalid');
        setTemplateHtml('<p>Invalid template received.</p>');
        return;
      }
      
      const populatedHtml = populateTemplate(template.html, rentalData, car);
      setTemplateHtml(populatedHtml);

      // Add the populated agreement to rentalData
      setRentalData((prev) => prev ? { ...prev, rentalAgreement: populatedHtml } : prev);
    } else {
      setTemplateHtml('<p>No template found.</p>');
    }
  };

  const handleDownloadTemplatePdf = async () => {
    const element = document.getElementById('template-html-content');
    if (element && templateHtml) {
      // Dynamically import html2pdf only when the user clicks Download
      // @ts-ignore
      const { default: html2pdf } = await import('html2pdf.js');
      const clientLastName = rentalData?.client?.lastName
        ? rentalData.client.lastName.replace(/[^a-z0-9]/gi, '_')
        : 'client';
      html2pdf().from(element).set({
        margin: 10,
        filename: `rental-agreement-${clientLastName}.pdf`,
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      }).save();
    }
  };

  return (
    <div className="space-y-5 md:space-y-6 animate-fade-in">

      <div className="flex items-center justify-between gap-3">
        <button onClick={() => navigate(-1)} className="btn-secondary shrink-0">
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back
        </button>
        <h1 className="text-xl md:text-2xl font-bold text-gray-900 truncate">Rental Summary</h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
        <div className="card p-4 sm:p-6">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Client Information</h2>
          <dl className="space-y-2">
            <div className="flex justify-between gap-4 text-sm"><dt className="text-gray-500 shrink-0">Name</dt><dd className="font-medium text-gray-900 text-right min-w-0 break-words">{rentalData.client.firstName} {rentalData.client.lastName}</dd></div>
            <div className="flex justify-between gap-4 text-sm"><dt className="text-gray-500 shrink-0">Phone</dt><dd className="font-medium text-gray-900 text-right min-w-0 break-words">{rentalData.client.phone}</dd></div>
            <div className="flex justify-between gap-4 text-sm"><dt className="text-gray-500 shrink-0">Email</dt><dd className="font-medium text-gray-900 text-right min-w-0 break-words">{rentalData.client.email}</dd></div>
          </dl>
        </div>

        <div className="card p-4 sm:p-6">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Vehicle Details</h2>
          <dl className="space-y-2">
            <div className="flex justify-between gap-4 text-sm"><dt className="text-gray-500 shrink-0">Car</dt><dd className="font-medium text-gray-900 text-right min-w-0 break-words">{car.make} {car.model}</dd></div>
            <div className="flex justify-between gap-4 text-sm"><dt className="text-gray-500 shrink-0">Matricule</dt><dd className="font-medium text-gray-900 text-right min-w-0 break-words">{car.matricule}</dd></div>
          </dl>
        </div>

        <div className="card p-4 sm:p-6">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Rental Period</h2>
          <dl className="space-y-2">
            <div className="flex justify-between gap-4 text-sm"><dt className="text-gray-500 shrink-0">Start Date</dt><dd className="font-medium text-gray-900 text-right min-w-0 break-words">{formatDateTime(rentalData.startDate)}</dd></div>
            <div className="flex justify-between gap-4 text-sm"><dt className="text-gray-500 shrink-0">End Date</dt><dd className="font-medium text-gray-900 text-right min-w-0 break-words">{formatDateTime(rentalData.endDate)}</dd></div>
          </dl>
        </div>

        <div className="card p-4 sm:p-6">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Documents</h2>
          <button onClick={handleViewAgreement} className="btn-secondary text-sm w-full sm:w-auto">
            <FileText className="h-4 w-4 mr-2 text-primary-500" />
            View Rental Agreement
          </button>
        </div>
      </div>

      <div className="card p-4 sm:p-6">
        <h2 className="text-base font-semibold text-gray-900 mb-5">Required Documents</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
          {(['driverLicense', 'idCard'] as const).map((type) => {
            const docName = type === 'driverLicense' ? 'Driver License' : 'ID Card';
            const label = type === 'driverLicense' ? "Driver's License" : 'ID Card';
            const uploaded = documentFiles[type === 'driverLicense' ? 'driverLicense' : 'idCard'];
            return (
              <div key={type} className="space-y-3">
                <h3 className="text-sm font-semibold text-gray-700">{label}</h3>
                <div className="flex items-center gap-3">
                  <label className="flex-1 cursor-pointer">
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) handleFileUpload(type, file); }} />
                    <div className={`flex items-center justify-center gap-2 px-4 py-4 sm:py-3 rounded-xl border-2 border-dashed transition-colors ${
                      uploaded ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-gray-200 bg-gray-50 text-gray-500 hover:border-primary-300 hover:bg-primary-50/30'
                    }`}>
                      <Upload className="h-4 w-4" />
                      <span className="text-sm font-medium">{uploaded ? `${docName} Uploaded ✓` : `Upload ${label}`}</span>
                    </div>
                  </label>
                  {uploaded && (
                    <button onClick={() => handlePreview(type)} aria-label={`Preview ${label}`} className="flex items-center justify-center w-12 h-12 sm:w-10 sm:h-10 rounded-xl border border-gray-200 text-gray-500 hover:text-primary-600 hover:border-primary-300 bg-white shadow-sm transition-colors">
                      <Eye className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end">
        <button onClick={handleCreateRental} disabled={loading} className="btn-primary w-full sm:w-auto py-3 sm:py-2.5">
          <Check className="h-4 w-4 mr-2" />
          {loading ? 'Creating…' : 'Confirm & Create Rental'}
        </button>
      </div>

      {/* Rental Agreement Template Modal */}
      {templateHtml && (
        <div className="modal-backdrop">
          <div className="modal-fullscreen">
            <div className="flex justify-between items-center gap-3 px-4 sm:px-5 py-3 sm:py-4 border-b border-gray-100">
              <h2 className="text-base font-semibold text-gray-900 truncate">Rental Agreement</h2>
              <div className="flex items-center gap-2 shrink-0">
                <button onClick={handleDownloadTemplatePdf} className="btn-primary text-sm py-2">Download</button>
                <button onClick={() => setTemplateHtml(null)} aria-label="Close" className="flex items-center justify-center w-9 h-9 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors text-xl">×</button>
              </div>
            </div>
            <div className="flex-1 min-h-0 p-3 sm:p-5 overflow-auto overscroll-contain">
              <div id="template-html-content" dangerouslySetInnerHTML={{ __html: templateHtml }} className="prose max-w-none" />
            </div>
          </div>
        </div>
      )}

      {showPreview && (
        <div className="modal-backdrop">
          <div className="modal-fullscreen">
            <div className="flex justify-between items-center px-4 sm:px-5 py-3 sm:py-4 border-b border-gray-100">
              <h2 className="text-base font-semibold text-gray-900">Document Preview</h2>
              <button onClick={() => { URL.revokeObjectURL(showPreview); setShowPreview(null); }} aria-label="Close" className="flex items-center justify-center w-9 h-9 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors text-xl">×</button>
            </div>
            <div className="flex-1 min-h-0 p-2 sm:p-4 flex justify-center items-center bg-gray-50 sm:bg-white">
              <img src={showPreview} alt="Document Preview" style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain', borderRadius: '8px' }} className="shadow-md" draggable={false} onDragStart={e => e.preventDefault()} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default RentalSummary;