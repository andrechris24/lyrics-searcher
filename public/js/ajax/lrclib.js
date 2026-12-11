/* global Swal, blobDL, swalConfirm, toast, basicForm, advancedForm */
let plainContents, syncedContents, wbwContents, fileName;
const lyricsModal = document.getElementById("modalLRCLib"),
	plainDL = document.getElementById("download-link-lrclib-plain"),
	syncedDL = document.getElementById("download-link-lrclib-synced"),
	wbwDL = document.getElementById("download-link-lrclib-wbw");
if (lyricsModal) {
	lyricsModal.addEventListener("show.coreui.modal", (event) => {
		const button = event.relatedTarget;

		// Extract info from data-coreui-* attributes
		const songName = button.getAttribute("data-coreui-title"),
			artistName = button.getAttribute("data-coreui-artist"),
			albumName = button.getAttribute("data-coreui-album"),
			syncedLyrics = button.getAttribute("data-coreui-synced"),
			plainLyrics = button.getAttribute("data-coreui-plain"),
			wbwLyrics = button.getAttribute("data-coreui-lyricsfile"),
			duration = button.getAttribute("data-coreui-duration"),
			lyricID = button.getAttribute("data-coreui-id"),
			wordSync=button.getAttribute("data-coreui-wordbyword");

		// Update the modal's content
		const songArtist = document.getElementById("lrclib-song-artist"),
			songTitle = document.getElementById("lrclib-song-title"),
			songAlbum = document.getElementById("lrclib-song-album"),
			songDuration = document.getElementById("lrclib-song-duration"),
			plainContainer = document.getElementById("lrclib-content");
		plainContainer.textContent = plainLyrics;
		songArtist.textContent = artistName;
		songTitle.textContent = songName;
		songAlbum.textContent = albumName;
		songDuration.textContent = duration;

		// Set file name and contents on save
		fileName = `${songArtist.textContent} - ${songTitle.textContent}`;
		plainContents = `${fileName}\n\n${plainLyrics}`;
		if (syncedLyrics === "" || syncedLyrics === null) {
			syncedDL.classList.add("disabled");
			syncedContents = null;
			$("#lrclib-lyric-type").text("Plain");
		} else {
			syncedDL.classList.remove("disabled");
			syncedContents =
				`[id:${lyricID}]\n[ar:${artistName}]\n[ti:${songName}]\n[al:${albumName}]\n` +
				`[by:LRCLib]\n[length:${songDuration.textContent}]\n${syncedLyrics}`;
			$("#lrclib-lyric-type").text("Synced");
		}
		if (wordSync==true ||wordSync==1) {
			wbwDL.classList.remove("disabled");
			wbwContents = wbwLyrics;
			$("#lrclib-lyric-type").text("Word-by-word");
		} else {
			wbwDL.classList.add("disabled");
			wbwContents = null;
		}
	});
} else console.warn("No lyrics list modal found");
document.addEventListener("focusin", (e) => {
	if (e.target.closest('[class*="swal2-"]') !== null)
		e.stopImmediatePropagation(); //Prevent modal from stealing focus
});
$(basicForm).submit(function (event) {
	event.preventDefault();
	sendAjax("/lrclib/results", $(basicForm).serialize());
});
$(advancedForm).submit(function (event) {
	event.preventDefault();
	sendAjax("/lrclib/advanced/results", $(advancedForm).serialize());
});
function sendAjax(url, data) {
	$("#lrclib-container").html("");
	$("form :input").prop("disabled", true);
	$("#lrclib-loader").removeClass("d-none");
	$.ajax({
		url: url,
		data: data
	})
		.done(function (r) {
			$("#lrclib-container").html(r.html);
		})
		.fail(function (xhr, st, err) {
			console.warn(`${st}: ${err}`);
			try {
				if (xhr.status === 422) {
					if (typeof xhr.responseJSON.errors.title !== "undefined")
						$("#track-name").addClass("is-invalid");
					if (typeof xhr.responseJSON.errors.artist !== "undefined")
						$("#artist-name").addClass("is-invalid");
					if (typeof xhr.responseJSON.errors.album !== "undefined")
						$("#album-name").addClass("is-invalid");
					if (typeof xhr.responseJSON.errors.query !== "undefined")
						$("#basic-search-query").addClass("is-invalid");
				}
				toast.fire({
					icon: "error",
					text:
						st === "timeout"
							? "Connection timed out"
							: (xhr.responseJSON?.message ?? "Server connection was lost")
				});
			} catch (e) {
				console.error(e);
				toast.fire({
					icon: "error",
					text: "An error occurred while marking input errors. Please report to developer."
				});
			}
		})
		.always(function () {
			$("#lrclib-loader").addClass("d-none");
		});
}
plainDL.onclick = function (e) {
	e.preventDefault();
	blobDL(plainContents, `${fileName}.txt`);
};
syncedDL.onclick = function (e) {
	e.preventDefault();
	blobDL(syncedContents, `${fileName}.lrc`);
};
wbwDL.onclick = function (e) {
	e.preventDefault();
	swalConfirm
		.fire({
			title: "Convert to LRC format?",
			text: "LRCLib's Word-by-word lyric is in Lyricsfile format and only a few players supported. Convert to LRC?",
			customClass: {
				confirmButton: "btn btn-primary btn-lg",
				denyButton: "btn btn-danger btn-lg me-2",
				cancelButton: "btn btn-warning btn-lg me-2"
			},
			denyButtonText: "No",
			showDenyButton: true,
			preConfirm: async function () {
				try {
					const response = await $.ajax({
						headers: {
							"X-CSRF-TOKEN": $('meta[name="csrf-token"]').attr("content")
						},
						type: "POST",
						url: "/lrclib/convert",
						data: { content: wbwContents },
						success: function (data) {
							return JSON.stringify(data);
						},
						error: function (xhr, st, err) {
							console.warn(`${st}: ${err}`);
							throw new Error(
								st === "timeout"
									? "Connection timed out"
									: (xhr.responseJSON?.message ?? "Server connection was lost")
							);
						}
					});
					return response;
				} catch (e) {
					console.warn(e);
					Swal.showValidationMessage(
						`Failed to convert: ${e.responseJSON?.message ?? "Connection lost or timed out"}`
					);
				}
			}
		})
		.then((result) => {
			if (result.isConfirmed) blobDL(result.value.lrc, `${fileName}.lrc`);
			else if (result.isDenied)
				blobDL(wbwContents, `${fileName}.lyricsfile.yaml`);
			else console.warn("Download aborted");
		});
};
