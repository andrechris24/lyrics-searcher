/* global toast, blobDL, coreui, musicDL */
let syncedLyricContents,
	sylLyricContent,
	plainLyricContent,
	multisylLyricContent,
	ttmlContent,
	fileName,
	sourceName,
	appleLrcReq;
const lyricsModal = document.getElementById("modalLyrics"),
	plainLyricDL = document.getElementById("dl-plain"),
	syncedLyricDL = document.getElementById("dl-synced"),
	sylLyricDL = document.getElementById("dl-syllyric"),
	multiSylLyricDL = document.getElementById("dl-multisyllyric"),
	ttmlDL = document.getElementById("dl-ttml"),
	previewModal = document.getElementById("modalPreviewSong"),
	player = $("#preview-player");
if (lyricsModal) {
	lyricsModal.addEventListener("show.coreui.modal", (event) => {
		const button = event.relatedTarget;

		// Extract info from data-coreui-* attributes
		const songName = button.getAttribute("data-coreui-track"),
			artistName = button.getAttribute("data-coreui-artist"),
			albumName = button.getAttribute("data-coreui-album"),
			songID = button.getAttribute("data-coreui-id"),
			duration = button.getAttribute("data-coreui-duration"),
			source = button.getAttribute("data-coreui-source");

		// Update the modal's content
		$("#song-album").text(albumName);
		$("#song-duration").text(duration);
		$("#song-title").text(songName);
		$("#song-artist").text(artistName);
		switch (source) {
			case 'lyrically':
				sourceName = 'Lyrically';
				break;
			case 'paxsenix':
				sourceName = 'Paxsenix';
				break;
			case 'zarz':
				sourceName = 'Zarz LRC API';
				break;
			default:
				sourceName = null;
				break;
		}
		$("#lyric-source").text(sourceName);

		// Set file name and contents on save
		fileName = `${artistName} - ${songName}`;
		setTimeout(
			appleLrcReq = $.ajax({
				url: "/apple/get",
				data: {
					id: songID,
					source: source
				},
				beforeSend: function () {
					$(".placeholder-glow").removeClass("d-none");
					$("#lyrics-content").text("");
					$("#song-writers").text("");
					$("#song-lyric-type").text("");
					$("#save-btn").prop("disabled", true);
				},
				complete: function () {
					$(".placeholder-glow").addClass("d-none");
				},
				success: function (data) {
					try {
						const metaLyric =
							`[id:${data.id}]\n[ar:${artistName}]\n[ti:${songName}]\n[al:${albumName}]\n` +
							`[length:${duration}]\n${data.writers !== null || data.writers !== "" ? `[lr:${data.writers}]\n` : ""}`;
						$("#save-btn").prop("disabled", false);
						if (data.synced !== null && data.synced !== "") {
							$("#dl-synced").removeClass("disabled");
							syncedLyricContents = `${metaLyric}${!data.synced.includes("[by:") ? `[by:Apple Music (${sourceName})]\n` : ""}${data.synced}`;
						} else {
							$("#dl-synced").addClass("disabled");
							syncedLyricContents = "";
						}
						if (data.type === "Syllable") {
							$("#dl-syllyric").removeClass("disabled");
							sylLyricContent = `${metaLyric}[by:Apple Music (${sourceName})]\n${data.syllable}`;
							$("#dl-multisyllyric").removeClass("disabled");
							multisylLyricContent = `${metaLyric}[by:Apple Music (${sourceName})]\n${data.multisyl}`;
						} else {
							sylLyricContent = "";
							$("#dl-syllyric").addClass("disabled");
							multisylLyricContent = "";
							$("#dl-multisyllyric").addClass("disabled");
						}
						if (data.ttml !== null && data.ttml !== "") {
							$("#dl-ttml").removeClass("disabled");
							ttmlContent = data.ttml;
						} else {
							$("#dl-ttml").addClass("disabled");
							ttmlContent = "";
						}
						plainLyricContent = `${fileName}\n\n${data.plain}`;
						$("#song-writers").text(data.writers);
						$("#song-lyric-type").text(data.type);
						$("#lyrics-content").text(data.plain);
					} catch (e) {
						console.error(e);
						toast.fire({
							icon: "error",
							text: "Script error detected while fetching lyric. Please contact site owner."
						});
					}
				},
				error: function (xhr, st, err) {
					console.warn(`${st}: ${err}`);
					if (st === "abort") return;
					toast.fire({
						icon: "error",
						text:
							st === "timeout"
								? "Connection timed out"
								: (xhr.responseJSON?.message ?? "Server connection was lost")
					});
					$("#modalLyrics").modal("hide");
				}
			}), 500);
	});
	lyricsModal.addEventListener("hide.coreui.modal", () => {
		if (appleLrcReq && appleLrcReq.readyState !== 4) {
			appleLrcReq.abort();
			console.warn("Aborted Apple lyric request");
		}
	});
} else console.warn("No lyrics modal found");
if (previewModal) {
	previewModal.addEventListener("show.coreui.modal", function (e) {
		const attr = e.relatedTarget;
		const songName = attr.getAttribute("data-coreui-track"),
			artistName = attr.getAttribute("data-coreui-artist"),
			albumName = attr.getAttribute("data-coreui-album"),
			songLink = attr.getAttribute("data-coreui-link"),
			duration = attr.getAttribute("data-coreui-duration");
		$("#preview-album").text(albumName);
		$("#preview-duration").text(duration);
		$("#preview-title").text(songName);
		$("#preview-artist").text(artistName);
		$("#preview-song").attr("src", songLink);
		player[0].pause();
		player[0].load();
		player[0].oncanplaythrough = player[0].play();
	});
	previewModal.addEventListener("hidden.coreui.modal", function () {
		player[0].pause();
	});
} else console.warn("No song preview modal exist");
$("#apple-form").submit(function (event) {
	event.preventDefault();
	const formData = $(this).serialize();
	$("form :input").prop("disabled", true);
	$("#apple-container").html("");
	$("#apple-loader").removeClass("d-none");
	$.ajax({
		url: "/apple/results",
		data: formData
	})
		.done(function (r) {
			$("#apple-container").html(r.html);
			const openTooltip = document.querySelectorAll(
				'[data-coreui-toggle="tooltip"]'
			);
			// eslint-disable-next-line no-unused-vars
			const openList = [...openTooltip].map(
				(tooltipTriggerEl) => new coreui.Tooltip(tooltipTriggerEl)
			);
			$(".download-btn").on("click", function () {
				$.LoadingOverlay("show");
				const href = $(this).data("href"),
					artist = $(this).data("artist"),
					title = $(this).data("title");
				$.ajax({
					url: `/apple/download`,
					data: { url: href },
					complete: function () {
						$.LoadingOverlay("hide");
					},
					success: function (r) {
						musicDL(r.directUrl, `${artist} - ${title}`);
					},
					error: function (xhr, st, err) {
						console.warn(`${st}: ${err}`);
						toast.fire({
							icon: "error",
							text:
								st === "timeout"
									? "Connection timed out"
									: (xhr.responseJSON?.message ?? 'Server connection was lost')
						});
					}
				});
			});
		})
		.fail(function (xhr, st, err) {
			console.warn(`${st}: ${err}`);
			if (
				xhr.status === 422 &&
				typeof xhr.responseJSON.errors.query !== "undefined"
			)
				$("#basic-search-query").addClass("is-invalid");
			toast.fire({
				icon: "error",
				text:
					st === "timeout"
						? "Connection timed out"
						: (xhr.responseJSON?.message ?? "Server connection was lost")
			});
		})
		.always(function () {
			$("#apple-loader").addClass("d-none");
		});
});
syncedLyricDL.onclick = function (e) {
	e.preventDefault();
	blobDL(syncedLyricContents, `${fileName}.lrc`);
};
sylLyricDL.onclick = function (e) {
	e.preventDefault();
	blobDL(sylLyricContent, `${fileName}.lrc`);
};
multiSylLyricDL.onclick = function (e) {
	e.preventDefault();
	blobDL(multisylLyricContent, `${fileName}.lrc`);
};
plainLyricDL.onclick = function (e) {
	e.preventDefault();
	blobDL(plainLyricContent, `${fileName}.txt`);
};
ttmlDL.onclick = function (e) {
	e.preventDefault();
	blobDL(ttmlContent, `${fileName}.ttml`, "application/ttml+xml");
};
