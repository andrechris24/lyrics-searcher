/* global blobDL, toast, Swal, basicForm, coreui, musicDL */
let plainContents, syncedContents, srtContents, fileName, meta, srtIdx, spotifyLrcReq;
const plainDL = document.getElementById("download-link-plain"),
	syncedDL = document.getElementById("download-link-synced"),
	srtDL = document.getElementById("download-link-srt"),
	// richsyncDL = document.getElementById("download-link-richsync"),
	lyricsModal = document.getElementById("modalMX"),
	previewModal = document.getElementById("modalPreviewSong"),
	player = $("#preview-player");
document.addEventListener("focusin", (e) => {
	if (e.target.closest('[class*="swal2-"]') !== null)
		e.stopImmediatePropagation(); //Prevent modal from stealing focus
});
$(basicForm).submit(function (event) {
	event.preventDefault();
	const formData = $(this).serialize();
	$("#spotify-container").html("");
	$("form :input").prop("disabled", true);
	$("#spotify-loader").removeClass("d-none");
	$.ajax({ url: "/spotify/results", data: formData })
		.done(function (r) {
			$("#spotify-container").html(r.html);
			const openTooltip = document.querySelectorAll(
				'[data-coreui-toggle="tooltip"]'
			);
			// eslint-disable-next-line no-unused-vars
			const openList = [...openTooltip].map(
				(tooltipTriggerEl) => new coreui.Tooltip(tooltipTriggerEl)
			);
			$(".download-btn").on("click", function () {
				Swal.fire({
					title: "Download song?",
					text: "This will download song from Spotify. Lyric will be embedded inside song if available (Tested with Spotify source)",
					showCancelButton: true,
					confirmButtonText: "Download",
					cancelButtonText: "Cancel",
					customClass: {
						confirmButton: "btn btn-primary btn-lg ms-2",
						cancelButton: "btn btn-danger btn-lg"
					},
					buttonsStyling: false,
					inputOptions: {
						spotify: "Spotify",
						spotdl: "SpotDL",
						youtube: "YouTube",
						deezer: "Deezer"
					},
					input: "select",
					inputPlaceholder: "Select download source",
					inputValidator: (value) => {
						return new Promise((resolve) => {
							if (!value) resolve("Please select download source to continue");
							else resolve();
						});
					},
					reverseButtons: true,
					showLoaderOnConfirm: true,
					preConfirm: async (value) => {
						try {
							const response = await $.ajax({
								url: "/spotify/download",
								data: { url: $(this).data("href"), source: value }
							})
								.done(function (data) {
									return JSON.stringify(data);
								})
								.fail(function (xhr, st, err) {
									console.warn(`${st}: ${err}`);
									throw new Error(
										st === "timeout"
											? "Connection timed out"
											: (xhr.responseJSON?.message ??
												"Server connection was lost")
									);
								});
							return response;
						} catch (error) {
							Swal.showValidationMessage(
								`${error.responseJSON?.message ?? "Server connection was lost or timed out"}`
							);
						}
					},
					allowOutsideClick: () => !Swal.isLoading(),
					allowEscapeKey: () => !Swal.isLoading(),
					allowEnterKey: () => !Swal.isLoading()
				}).then((result) => {
					if (result.isConfirmed) {
						musicDL(
							result.value.directUrl,
							`${$(this).data("artist")} - ${$(this).data("title")}`
						);
					}
				});
			});
		})
		.fail(function (xhr, st, err) {
			console.warn(`${st}: ${err}`);
			if (st === 'abort') return;
			else if (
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
			$("#spotify-loader").addClass("d-none");
		});
});
if (lyricsModal) {
	lyricsModal.addEventListener("show.coreui.modal", function (e) {
		const btn = e.relatedTarget;
		const songName = btn.getAttribute("data-coreui-track"),
			artistName = btn.getAttribute("data-coreui-artist"),
			albumName = btn.getAttribute("data-coreui-album"),
			duration = btn.getAttribute("data-coreui-duration"),
			songID = btn.getAttribute("data-coreui-id");
		fileName = `${artistName} - ${songName}`;
		meta = `\n[ar:${artistName}]\n[ti:${songName}]\n[al:${albumName}]\n[length:${duration}]\n`;
		$("#song-title").text(songName);
		$("#song-artist").text(artistName);
		$("#song-album").text(albumName);
		$("#song-duration").text(duration);
		setTimeout(
			spotifyLrcReq=$.ajax({
				url: `/spotify/${songID}`,
				beforeSend: function () {
					$("#lyrics-content").text("");
					$("#song-copyright").text("");
					$("#lyric-type").text("");
					$(".placeholder-glow").removeClass("d-none");
					$("#save-btn").prop('disabled', true);
				},
				complete: function () {
					$(".placeholder-glow").addClass("d-none");
				},
				success: function (data) {
					try {
						if (Array.isArray(data.syllable) && data.syllable.length > 0) {
							console.log(data.syllable);
							toast.fire({
								icon: "info",
								text: "Syllable lyric found. Please inform site owner to implement this type."
							});
						}
						$("#save-btn").prop('disabled', false);
						plainContents = `${fileName}\n\n${data.plain}`;
						$("#lyric-type").text(data.type);
						if (
							data.synced === "" ||
							data.synced === null ||
							data.type === "UNSYNCED"
						) {
							syncedDL.classList.add("disabled");
							syncedContents = null;
						} else {
							syncedDL.classList.remove("disabled");
							syncedContents = `[id:${data.id}]${meta}[by:${data.provider}]\n`;
							for (const lines of data.synced) {
								syncedContents += `[${lines.timeTag}]${lines.words}\n`;
							}
						}
						if (
							data.srt === "" ||
							data.srt === null ||
							data.type === "UNSYNCED"
						) {
							srtDL.classList.add("disabled");
							srtContents = null;
						} else {
							srtDL.classList.remove("disabled");
							srtContents = "";
							srtIdx = 0;
							for (const srtLines of data.srt) {
								if (srtLines.words === "" || srtLines.words === "\u266a")
									continue;
								srtContents += `${++srtIdx}\n${srtLines.startTime} --> ${srtLines.endTime}\n${srtLines.words}\n\n`;
							}
						}
						$("#song-copyright").text(data.provider);
						$("#lyrics-content").text(data.plain);
					} catch (e) {
						console.error(e);
						toast.fire({
							icon: "error",
							text: "Script error detected while fetching lyric. Please contact site owner."
						});
					}
					// if (data.richsync === true || data.richsync === 1) {
					// 	track_id = data.track_id;
					// 	richsyncDL.classList.remove("disabled");
					// } else {
					// 	track_id = null;
					// 	richsyncDL.classList.add("disabled");
					// }
					// $("#song-release-date").text(data.release);
					// $("#song-last-update").text(data.updated);
					// $("#musixmatch-btn").attr("href", data.share);
				},
				error: function (xhr, st, err) {
					console.warn(`${st}: ${err}`);
					toast.fire({
						icon: "error",
						text:
							st === "timeout"
								? "Connection timed out"
								: (xhr.responseJSON?.message ?? "Server connection was lost")
					});
					$("#modalMX").modal("hide");
				}
			}),500
		);
	});
	lyricsModal.addEventListener("hide.coreui.modal", function () {
		if (spotifyLrcReq && spotifyLrcReq.readyState !== 4) {
			spotifyLrcReq.abort();
			console.warn("Aborted Spotify lyric request");
		}
	});
} else console.warn("No lyric preview modal found");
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
plainDL.onclick = function (e) {
	e.preventDefault();
	blobDL(plainContents, `${fileName}.txt`);
};
syncedDL.onclick = function (e) {
	e.preventDefault();
	blobDL(syncedContents, `${fileName}.lrc`);
};
srtDL.onclick = function (e) {
	e.preventDefault();
	blobDL(srtContents, `${fileName}.srt`);
};
// richsyncDL.onclick = function (e) {
// 	e.preventDefault();
// 	swalConfirm
// 		.fire({
// 			title: "Download Richsync lyric?",
// 			text: "Musixmatch richsync lyric is a word-by-word version of synced lyric and not all players are supported.",
// 			customClass: {
// 				confirmButton: "btn btn-primary btn-lg me-2",
// 				cancelButton: "btn btn-danger btn-lg"
// 			},
// 			cancelButtonText: "No",
// 			preConfirm: async function () {
// 				try {
// 					const response = await $.ajax({
// 						url: `/musixmatch/${track_id}/richsync`,
// 						success: function (data) {
// 							return JSON.stringify(data);
// 						},
// 						error: function (xhr, st, err) {
// 							console.warn(`${st}: ${err}`);
// 							throw new Error(
// 								xhr.responseJSON?.message ?? "Server connection was lost"
// 							);
// 						}
// 					});
// 					return response;
// 				} catch (e) {
// 					Swal.showValidationMessage(
// 						`Download failed: ${e.responseJSON?.message ?? "Server connection was lost"}`
// 					);
// 				}
// 			}
// 		})
// 		.then((result) => {
// 			if (result.isConfirmed) {
// 				blobDL(
// 					`[id:${result.value.id}]${meta}${result.value.content}`,
// 					`${fileName}.lrc`
// 				);
// 			}
// 		});
// };
