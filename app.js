const SHADOW_CONFIG = {
    github: {
        owner: "ShadowElixir",
        repo: "shadowos-linux",
        workflowFile: "build-iso.yml"
    },
    sourceforge: {
        project: "shadowos-linux"
    }
};

const runtimeState = {
    base: null,
    de: null,
    gpu: null,
    arch: null,
    steam: null,
    channel: null,
    liveData: {
        suiteId: null,
        artifacts: {}
    }
};

let selectionToken = 0;

document.addEventListener("DOMContentLoaded", () => {
    initializeUIEventListeners();
    fetchLatestArtifacts();
});

function initializeUIEventListeners() {
    document.querySelectorAll(".selector-grid button").forEach(button => {
        button.addEventListener("click", e => {
            const currentButton = e.currentTarget;
            const parentGrid = currentButton.parentElement;
            const matrixStep = parentGrid.getAttribute("data-step");
            const elementValue = currentButton.getAttribute("data-value");

            parentGrid.querySelectorAll("button").forEach(btn => {
                btn.classList.remove("active");
            });

            currentButton.classList.add("active");

            if (matrixStep === "base") {
                runtimeState.base = elementValue;
                runtimeState.arch = null;
                document.querySelectorAll("#step-arch button").forEach(btn => btn.classList.remove("active"));
            }

            if (matrixStep === "de") {
                runtimeState.de = elementValue;
            }

            if (matrixStep === "gpu") {
                runtimeState.gpu = elementValue;
            }

            if (matrixStep === "arch") {
                runtimeState.arch = elementValue;
            }

            if (matrixStep === "steam") {
                runtimeState.steam = elementValue;
            }

            if (matrixStep === "channel") {
                runtimeState.channel = elementValue;
            }

            evaluateShadowPipeline();
        });
    });
}

async function fetchLatestArtifacts() {
    const { owner, repo, workflowFile } = SHADOW_CONFIG.github;

    const runUrl =
        `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflowFile}/runs?status=success&per_page=1`;

    try {
        const runResponse = await fetch(runUrl);

        if (!runResponse.ok) {
            throw new Error(
                `Workflow API responded with status: ${runResponse.status}`
            );
        }

        const runData = await runResponse.json();

        if (!runData.workflow_runs || runData.workflow_runs.length === 0) {
            throw new Error("No successful runs discovered in history.");
        }

        const latestRun = runData.workflow_runs[0];
        const runId = latestRun.id.toString();

        runtimeState.liveData.suiteId =
            latestRun.check_suite_id.toString();

        const artifactsUrl =
            `https://api.github.com/repos/${owner}/${repo}/actions/runs/${runId}/artifacts?per_page=100`;

        const artifactResponse = await fetch(artifactsUrl);

        if (!artifactResponse.ok) {
            throw new Error(
                `Artifacts sub-API dropped: ${artifactResponse.status}`
            );
        }

        const artifactData = await artifactResponse.json();

        if (!artifactData.artifacts || artifactData.artifacts.length === 0) {
            throw new Error("Run log contains no archived zip payloads.");
        }

        runtimeState.liveData.artifacts = {};

        artifactData.artifacts.forEach(item => {
            const fileName = item.name;
            const internalArtifactId = item.id.toString();

            const prefixMatch = fileName.match(
                /^(shadowos-[a-z-]+?)-f\d+-(x86_64|arm64)-/
            );

            if (prefixMatch) {
                const [, prefix, fileArch] = prefixMatch;
                const variantKey = prefix.includes("lite")
                    ? `${prefix}-${fileArch}`
                    : prefix;

                const meta = fileName.match(
                    /-f(\d+)-(?:x86_64|arm64)-(\d{8})-([0-9a-f]+)\.zip$/
                );

                runtimeState.liveData.artifacts[variantKey] = {
                    name: fileName,
                    id: internalArtifactId,
                    expired: item.expired === true,
                    size: item.size_in_bytes || 0,
                    date: meta ? `${meta[2]}-${meta[3]}` : null,
                    isoName: fileName.replace(/\.zip$/, ".iso")
                };
            }
        });

        if (Object.keys(runtimeState.liveData.artifacts).length === 0) {
            throw new Error("No ShadowOS artifacts in the latest run.");
        }

        console.log(
            `Pipeline Indexed! Suite ID: ${runtimeState.liveData.suiteId}`
        );

        console.log(
            `Indexed ${Object.keys(runtimeState.liveData.artifacts).length} artifacts.`
        );

        console.log(
            "Available variants:",
            Object.keys(runtimeState.liveData.artifacts)
        );

        evaluateShadowPipeline();

    } catch (error) {
        console.error(
            "Failed to sync remote artifact tree:",
            error
        );
    }
}

// Folder layout used by build-iso.yml on SourceForge:
// <date>-<commit>/<desktop>/<gpu>/<steam|nosteam>/<stable|beta>/<iso>
// <date>-<commit>/lite/<gpu>/<arch>/<iso>
function variantFolders() {
    const { base, de, gpu, arch, steam, channel } = runtimeState;
    const gpuDir = gpu === "" ? "amd-intel" : gpu.slice(1);

    return base === "bazzite"
        ? [
            de === "linux" ? "cosmic" : de,
            gpuDir,
            steam === "-steam" ? "steam" : "nosteam",
            channel === "-beta" ? "beta" : "stable"
        ]
        : ["lite", gpuDir, arch];
}

function setVisible(el, show) {
    if (el) {
        el.classList.toggle("visible", show);
    }
}

function setDownloadDisabled(downloadBtn, fallbackBtn, opacity = "0.15") {
    if (downloadBtn) {
        downloadBtn.removeAttribute("href");
        downloadBtn.style.pointerEvents = "none";
        downloadBtn.style.opacity = opacity;
    }
    if (fallbackBtn) {
        fallbackBtn.removeAttribute("href");
        setVisible(fallbackBtn, false);
    }
}

function evaluateShadowPipeline() {
    const activeToken = ++selectionToken;
    const { base, de, gpu, arch, steam, channel } = runtimeState;
    const isBazzite = base === "bazzite";
    const isFedora = base === "fedora";

    const stepDe = document.getElementById("step-de");
    const stepGpu = document.getElementById("step-gpu");
    const stepArch = document.getElementById("step-arch");
    const stepSteam = document.getElementById("step-steam");
    const stepChannel = document.getElementById("step-channel");
    const finalDownload = document.getElementById("final-download");
    const downloadBtn = document.querySelector(".dynamic-download-trigger");
    const fallbackBtn = document.getElementById("fallback-download");

    setVisible(stepDe, isBazzite);
    setVisible(stepGpu, (isBazzite && de !== null) || isFedora);
    setVisible(stepArch, isFedora && gpu !== null);
    setVisible(stepSteam, isBazzite && de !== null && gpu !== null);
    setVisible(
        stepChannel,
        isBazzite && de !== null && gpu !== null && steam !== null
    );

    const order = isFedora
        ? ["step-base", "step-gpu", "step-arch"]
        : ["step-base", "step-de", "step-gpu", "step-steam", "step-channel"];

    order.forEach((id, index) => {
        const num = document.querySelector(`#${id} .step-num`);
        if (num) {
            num.textContent = index + 1;
        }
    });

    let variantTarget = null;

    if (isBazzite && de !== null && gpu !== null && steam !== null && channel !== null) {
        variantTarget = `shadowos-${de}${gpu}${steam}${channel}`;
    } else if (isFedora && gpu !== null && arch !== null) {
        variantTarget = `shadowos-lite${gpu}-${arch}`;
    }

    if (!variantTarget) {
        setVisible(finalDownload, false);
        return;
    }

    const { owner, repo } = SHADOW_CONFIG.github;
    const splitNote = document.getElementById("split-note");
    setVisible(splitNote, false);
    console.log("Looking for artifact:", variantTarget);

    // Until the GitHub API answers (or if it fails, e.g. 403), file names are
    // unknown, so link this variant's folder under "latest" on SourceForge.
    if (
        !runtimeState.liveData.suiteId ||
        Object.keys(runtimeState.liveData.artifacts).length === 0
    ) {
        const latestPath = ["latest", ...variantFolders()]
            .map(encodeURIComponent)
            .join("/");

        setDownloadDisabled(downloadBtn, fallbackBtn);
        if (downloadBtn) {
            downloadBtn.href =
                `https://sourceforge.net/projects/` +
                `${SHADOW_CONFIG.sourceforge.project}/files/${latestPath}/`;
            downloadBtn.style.pointerEvents = "auto";
            downloadBtn.style.opacity = "1";
        }
        setVisible(finalDownload, true);
        return;
    }

    const matchedArtifact = runtimeState.liveData.artifacts[variantTarget];

    if (matchedArtifact && matchedArtifact.date) {
        const folders = variantFolders();

        const sfPath = [matchedArtifact.date, ...folders, matchedArtifact.isoName]
            .map(encodeURIComponent)
            .join("/");

        // ISOs of 10 GB or more are uploaded to SourceForge as stored 7z volumes
        // (<iso>.7z.001, .002, ...), so open the folder page listing all parts.
        const SPLIT_MIN_BYTES = 10000000000;
        const isSplit = matchedArtifact.size >= SPLIT_MIN_BYTES;
        const sfBase =
            `https://sourceforge.net/projects/` +
            `${SHADOW_CONFIG.sourceforge.project}/files/`;
        const folderPath = [matchedArtifact.date, ...folders]
            .map(encodeURIComponent)
            .join("/");

        const sfUrl = isSplit
            ? `${sfBase}${folderPath}/`
            : `${sfBase}${sfPath}/download`;

        if (splitNote) {
            splitNote.textContent = isSplit
                ? "This ISO is split into multiple parts. Download all .7z.### parts into one folder, " +
                  "then extract the .001 file to get the ISO."
                : "";
            setVisible(splitNote, isSplit);
        }

        const nightlyUrl =
            `https://nightly.link/${owner}/${repo}` +
            `/suites/${runtimeState.liveData.suiteId}` +
            `/artifacts/${matchedArtifact.id}`;

        setDownloadDisabled(downloadBtn, fallbackBtn, "0.4");
        setVisible(finalDownload, true);

        if (downloadBtn) {
            downloadBtn.href = sfUrl;
            downloadBtn.style.pointerEvents = "auto";
            downloadBtn.style.opacity = "1";
        }
        if (fallbackBtn && !matchedArtifact.expired) {
            fallbackBtn.href = nightlyUrl;
            setVisible(fallbackBtn, true);
        } else if (fallbackBtn) {
            fallbackBtn.removeAttribute("href");
            setVisible(fallbackBtn, false);
        }

        console.log("Matched artifact:", matchedArtifact.name);
    } else {
        setDownloadDisabled(downloadBtn, fallbackBtn, "0.15");
        console.warn(`No artifact found for variant: ${variantTarget}`);
        setVisible(finalDownload, true);
    }
}
