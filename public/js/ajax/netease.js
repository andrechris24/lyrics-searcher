/* global blobDL, toast, zpad, basicForm */
let lyricContents, klyricContent, fileName, ext, neteaseLrcReq;
const lyricsModal = document.getElementById("modalLyrics"),
	lyricDL = document.getElementById("dl-synced"),
	klyricDL = document.getElementById("dl-klyric");
if (lyricsModal) {
	lyricsModal.addEventListener("show.coreui.modal", (event) => {
		const button = event.relatedTarget;

		// Extract info from data-coreui-* attributes
		const songName = button.getAttribute("data-coreui-title"),
			artistName = button.getAttribute("data-coreui-artist"),
			albumName = button.getAttribute("data-coreui-album"),
			songID = button.getAttribute("data-coreui-id"),
			duration = button.getAttribute("data-coreui-duration");
		const metaLyric =
			`[ar:${artistName}]\n[ti:${songName}]\n[al:${albumName}]\n` +
			`[by:NetEase]\n[length:${duration}]\n`;

		// Update the modal's content
		$("#song-album").text(albumName);
		$("#song-duration").text(duration);
		$("#song-title").text(songName);
		$("#song-artist").text(artistName);

		// Set file name and contents on save
		fileName = `${artistName} - ${songName}`;
		setTimeout(
			neteaseLrcReq = $.ajax({
				url: `/netease/${songID}`,
				beforeSend: function () {
					$(".placeholder-glow").removeClass("d-none");
					$("#lyrics-content").text("");
					$("#save-btn").prop("disabled", true);
				},
				complete: function () {
					$(".placeholder-glow").addClass("d-none");
				},
				success: function (data) {
					try {
						$("#save-btn").prop("disabled", false);
						if (typeof data.klyric !== "undefined") {
							if (data.klyric.lyric !== "" && data.klyric.lyric !== null) {
								$("#dl-klyric").removeClass("disabled");
								klyricContent = `${metaLyric}[ve:${data.klyric.version}]\n${parseKLyric(data.klyric.lyric)}`;
							} else {
								$("#dl-klyric").addClass("disabled");
								klyricContent = "";
							}
						} else {
							$("#dl-klyric").addClass("disabled");
							klyricContent = "";
						}
						if (!data.lrc.lyric.match(/\[(\d+):(\d+).(\d+)\]/)) {
							lyricContents = `${fileName}\n\n${data.lrc.lyric}`;
							ext = "txt";
						} else {
							lyricContents = `${metaLyric}[ve:${data.lrc.version ?? 1}]\n${data.lrc.lyric}`;
							ext = "lrc";
						}
						$("#lyrics-content").text(data.lrc.lyric);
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
			}),500
		);
		
	});
	lyricsModal.addEventListener("hide.coreui.modal", () => {
		if (neteaseLrcReq && neteaseLrcReq.readyState !== 4) {
			neteaseLrcReq.abort();
			console.warn("Aborted NetEase lyric request");
		}
	});
}
$(basicForm).submit(function (event) {
	event.preventDefault();
	$("#netease-container").html("");
	$("#netease-loader").removeClass("d-none");
	sendAjax($(this).serialize());
});
function sendAjax(data) {
	$("form :input").prop("disabled", true);
	$.ajax({
		url: "/netease/results",
		data: data
	})
		.done(function (r) {
			$("#netease-container").html(r.html);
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
			$("form :input").prop("disabled", false);
			$("#netease-container").LoadingOverlay("hide");
			$("#netease-loader").addClass("d-none");
		});
}
// eslint-disable-next-line no-unused-vars
function navigate(query, offset) {
	$("#netease-container").LoadingOverlay("show");
	sendAjax({ query: query, offset: offset });
	$("html, body").animate(
		{ scrollTop: $("#netease-container").offset().top },
		200
	);
}
lyricDL.onclick = function (e) {
	e.preventDefault();
	blobDL(lyricContents, `${fileName}.${ext}`);
};
klyricDL.onclick = function (e) {
	e.preventDefault();
	blobDL(klyricContent, `${fileName}.lrc`);
};
function parseKLyric(lyricText) {
	let matches,
		timestamp,
		enhancedlyricText = "";
	const metaRegex = /^\[(\S+):(\S+)\]$/,
		timestampsRegex = /^\[(\d+),(\d+)\]/,
		timestamps2Regex = /\((\d+),(\d+)\)([^(]*)/g,
		lines = lyricText.split(/[\n]/);
	for (const line of lines) {
		if ((matches = metaRegex.exec(line)))
			// meta info
			enhancedlyricText += `${matches[0]}\n`;
		else if ((matches = timestampsRegex.exec(line))) {
			let startTime = parseInt(matches[1]),
				duration = parseInt(matches[2]),
				lyricLine = `[${formatTime(startTime)}]`;
			// parse sub-timestamps
			let subMatches,
				subStartTime = startTime;
			while ((subMatches = timestamps2Regex.exec(line))) {
				let subDuration = parseInt(subMatches[2]),
					subWord = subMatches[3];
				lyricLine += `<${formatTime(subStartTime)}>${subWord}`;
				subStartTime += subDuration;
			}
			timestamp = formatTime(startTime + duration);
			enhancedlyricText += `${lyricLine}<${timestamp}>${$('meta[name="minilyrics-compatibility"]').attr("content") == true ? ` ${timestamp}` : ""}\n`;
		}
	}
	enhancedlyricText += `\n[${timestamp}]`;
	return enhancedlyricText;
}
function formatTime(time) {
	let t = Math.abs(time / 1000);
	const h = Math.floor(t / 3600);
	t -= h * 3600;
	const m = Math.floor(t / 60);
	t -= m * 60;
	const s = Math.floor(t),
		ms = t - s;
	return `${(h ? `${zpad(h)}:` : "") + zpad(m)}:${zpad(s)}.${zpad(Math.floor(ms * 100))}`;
}
