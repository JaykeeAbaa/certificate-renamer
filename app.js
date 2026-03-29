document.addEventListener('DOMContentLoaded', () => {
    const pdfFileInput = document.getElementById('pdf-file');
    const csvFileInput = document.getElementById('csv-file');
    const pdfDropArea = document.getElementById('pdf-drop-area');
    const csvDropArea = document.getElementById('csv-drop-area');
    const pdfMsgText = document.getElementById('pdf-msg-text');
    const csvMsgText = document.getElementById('csv-msg-text');
    const processBtn = document.getElementById('process-btn');
    const btnText = document.getElementById('btn-text');
    const btnSpinner = document.getElementById('btn-spinner');
    const statusMessage = document.getElementById('status-message');

    let pdfFile = null;
    let csvFile = null;

    // Handle drag and drop visuals
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        pdfDropArea.addEventListener(eventName, preventDefaults, false);
        csvDropArea.addEventListener(eventName, preventDefaults, false);
    });

    function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }

    ['dragenter', 'dragover'].forEach(eventName => {
        pdfDropArea.addEventListener(eventName, () => { pdfDropArea.classList.add('dragover'); }, false);
        csvDropArea.addEventListener(eventName, () => { csvDropArea.classList.add('dragover'); }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        pdfDropArea.addEventListener(eventName, () => { pdfDropArea.classList.remove('dragover'); }, false);
        csvDropArea.addEventListener(eventName, () => { csvDropArea.classList.remove('dragover'); }, false);
    });

    // Handle file selection via drop
    pdfDropArea.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length) {
            pdfFileInput.files = files;
            handlePdfSelect();
        }
    });

    csvDropArea.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length) {
            csvFileInput.files = files;
            handleCsvSelect();
        }
    });

    // Handle file selection via click
    pdfFileInput.addEventListener('change', handlePdfSelect);
    csvFileInput.addEventListener('change', handleCsvSelect);

    function handlePdfSelect() {
        if (pdfFileInput.files.length > 0) {
            pdfFile = pdfFileInput.files[0];
            pdfMsgText.textContent = pdfFile.name;
            pdfDropArea.classList.add('has-file');
            checkReady();
        }
    }

    function handleCsvSelect() {
        if (csvFileInput.files.length > 0) {
            csvFile = csvFileInput.files[0];
            csvMsgText.textContent = csvFile.name;
            csvDropArea.classList.add('has-file');
            checkReady();
        }
    }

    function checkReady() {
        if (pdfFile && csvFile) {
            processBtn.disabled = false;
        } else {
            processBtn.disabled = true;
        }
    }

    function showStatus(message, type) {
        statusMessage.textContent = message;
        statusMessage.className = `status-message ${type}`;
    }

    processBtn.addEventListener('click', async () => {
        if (!pdfFile || !csvFile) return;

        // UI Loading State
        processBtn.disabled = true;
        btnText.textContent = 'Processing...';
        btnSpinner.style.display = 'block';
        statusMessage.className = 'status-message hidden';

        try {
            // 1. Read CSV
            const csvText = await csvFile.text();

            // Parse CSV with PapaParse
            const parseResult = Papa.parse(csvText, {
                skipEmptyLines: true,
                header: false
            });

            // Flatten results to get array of names
            const names = parseResult.data.map(row => row[0]?.trim()).filter(name => name);

            if (names.length === 0) {
                throw new Error("No names found in the CSV. Please make sure the names are in the first column.");
            }

            // 2. Load PDF
            const pdfArrayBuffer = await pdfFile.arrayBuffer();
            const pdfDoc = await PDFLib.PDFDocument.load(pdfArrayBuffer);
            const pageCount = pdfDoc.getPageCount();

            if (pageCount < names.length) {
                throw new Error(`PDF has ${pageCount} pages, but CSV has ${names.length} names. PDF must have at least as many pages as names.`);
            }

            // 3. Create a zip file
            const zip = new JSZip();
            const rootFolder = zip.folder("Renamed_Certificates");

            // 4. Split PDF and add to zip
            for (let i = 0; i < names.length; i++) {
                const name = names[i];
                // Remove invalid characters from filename
                const safeName = name.replace(/[<>:"/\\|?*]+/g, '_').trim();

                const newPdf = await PDFLib.PDFDocument.create();
                newPdf.setTitle(safeName);
                newPdf.setProducer('CertiSplit Web App');
                newPdf.setCreator('CertiSplit');

                const [copiedPage] = await newPdf.copyPages(pdfDoc, [i]);
                newPdf.addPage(copiedPage);

                // useObjectStreams: false helps prevent some heuristic AV triggers
                const pdfBytes = await newPdf.save({ useObjectStreams: false });

                // Explicit file attributes prevent Windows Zip extractor security warnings
                rootFolder.file(`${safeName}.pdf`, pdfBytes, {
                    binary: true,
                    date: new Date()
                });
            }

            // 5. Generate Zip and Download
            btnText.textContent = 'Zipping files...';
            // Use STORE compression (no compression) because PDFs are already compressed,
            // and JSZip's DEFLATE can sometimes trigger Windows Defender heuristics.
            const zipBlob = await zip.generateAsync({
                type: 'blob',
                compression: 'STORE'
            });
            saveAs(zipBlob, 'Renamed_Certificates.zip');

            showStatus(`Successfully processed and zipped ${names.length} certificates!`, 'success');

        } catch (error) {
            console.error("Processing generated an error:", error);
            showStatus(error.message || "An error occurred during processing.", 'error');
        } finally {
            // Reset UI Loading State
            processBtn.disabled = false;
            btnText.textContent = 'Split & Rename';
            btnSpinner.style.display = 'none';
        }
    });
});
