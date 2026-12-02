<?php

namespace App\Http\Controllers;

use Illuminate\Http\{Request, Client\ConnectionException};
use Illuminate\Support\Facades\{Http, Log, Session};
use Illuminate\Support\Str;
use JsonException;
use Stevebauman\Location\Facades\Location;

class MusixmatchController extends Controller
{
	private const array MX_HEADER = ["cookie" => "AWSELBCORS=0; AWSELB=0"];
	public const array MX_MACRO_HEADER = [
		'Host'  => 'apic-appmobile.musixmatch.com',
		'authority' => 'apic-appmobile.musixmatch.com',
		'X-Cookie' => 'x-mxm-token-guid=',
		'x-mxm-app-version' => '10.1.1',
		'X-User-Agent' => 'Musixmatch/2025120901 CFNetwork/3860.300.31 Darwin/25.2.0',
		'Accept-Language' => 'en-US,en;q=0.9',
		'Connection' => 'keep-alive',
		'Accept' => 'application/json'
	];
	public const MX_MACRO_URL = 'https://apic-appmobile.musixmatch.com/ws/1.1/macro.subtitles.get';
	public static string $url = 'https://apic-appmobile.musixmatch.com/ws/1.1/';
	private static array $query = [
		'user_language' => 'en',
		'app_id' => 'mac-ios-v2.0',
		// 'subtitle_format' => 'lrc',
		'page_size' => 20,
		'f_has_lyrics' => 1
	];
	public static array $macro_query = [
		'user_language' => 'en',
		'format' => 'json',
		'namespace' => 'lyrics_richsynched',
		'app_id' => 'mac-ios-v2.0'
	];
	public function standard(Request $req)
	{
		try {
			$req->validate([
				'query' => 'required',
				'type' => 'required|in:all,track,artist,lyrics,track_artist,writer',
				'page' => 'nullable|integer|min:1'
			]);
			self::generateToken();
			$query = self::$query;
			$query['usertoken'] = Session::get('mx_token');
			$query['page'] = $req['page'] ?? 1;
			switch ($req['type']) {
				case 'track':
					$query['q_track'] = $req['query'];
					break;
				case 'artist':
					$query['q_artist'] = $req['query'];
					break;
				case 'lyrics':
					$query['q_lyrics'] = $req['query'];
					break;
				case 'track_artist':
					$query['q_track_artist'] = $req['query'];
					break;
				case 'writer':
					$query['q_writer'] = $req['query'];
					break;
				default:
					$query['q'] = $req['query'];
					break;
			}
			$r = Http::retry(2, 5000, throw: false)->timeout(25000)
				->withHeaders(self::MX_HEADER)->get(self::$url . 'track.search', $query)
				->json(null, null, JSON_THROW_ON_ERROR);
			$header = $r['message']['header'];
			if ($header['status_code'] !== 200) {
				Log::error('Musixmatch response failed: ', $r);
				abort(
					$header['status_code'],
					'Error loading results: ' . parent::getMXerror($header)
				);
			}
			$data = $r['message']['body']['track_list'];
			return response()->json(
				['html' => view('musixmatch.list', compact('data', 'header'))->render()]
			);
		} catch (ConnectionException | JsonException $th) {
			abort(500, 'Error loading results: ' . self::matchMXError($th));
		}
	}
	public function advanced(Request $req)
	{
		try {
			$req->validate([
				'title' => 'nullable|required_without_all:artist,lyrics|string',
				'artist' => 'nullable|required_without_all:title,lyrics|string',
				'lyrics' => 'nullable|required_without_all:title,artist|string',
				'page' => 'nullable|integer|min:1'
			]);
			self::generateToken();
			$query = self::$query;
			$query['usertoken'] = Session::get('mx_token');
			$query['q_track'] = $req['title'];
			$query['q_artist'] = $req['artist'];
			$query['q_lyrics'] = $req['lyrics'];
			$query['page'] = $req['page'] ?? 1;
			$r = Http::retry(2, 5000, throw: false)->timeout(25000)
				->withHeaders(self::MX_HEADER)->get(self::$url . 'track.search', $query)
				->json(null, null, JSON_THROW_ON_ERROR);
			$header = $r['message']['header'];
			if ($header['status_code'] !== 200) {
				Log::error('Musixmatch response failed: ', $r);
				abort(
					$header['status_code'],
					'Error loading results: ' . parent::getMXerror($header)
				);
			}
			$data = $r['message']['body']['track_list'];
			return response()->json([
				'html' => view('musixmatch.list', compact('data', 'header'))->render()
			]);
		} catch (ConnectionException | JsonException $th) {
			abort(500, 'Error loading results: ' . self::matchMXError($th));
		}
	}
	public function charts(Request $req)
	{
		$req->validate(['chart' => 'in:top,hot,mxmweekly,mxmweekly_new']);
		self::generateToken();
		$query = self::$query;
		$query['usertoken'] = Session::get('mx_token');
		$query['chart_name'] = $req['chart'];
		$typeName = match ($req['chart']) {
			'top' => 'Top Songs',
			'hot' => 'Popular Lyrics',
			'mxmweekly' => 'Weekly',
			'mxmweekly_new' => 'New Releases',
			default => null
		};
		if ($req['worldwide'] === 'on' && $req['chart'] !== 'top') {
			$query['country'] = 'xw';
			$country = 'Worldwide';
		} else if ($position = Location::get()) {
			$query['country'] = $position->countryCode;
			$country = $position->countryName;
		} else {
			Log::warning('Failed to locate country for IP ' . $req->ip());
			$query['country'] = 'id';
			$country = 'Indonesia (Failed to retrieve your country)';
		}
		try {
			$r = Http::retry(2, 5000, throw: false)->timeout(25000)
				->withHeaders(self::MX_HEADER)->get(self::$url . 'chart.tracks.get', $query)
				->json(null, null, JSON_THROW_ON_ERROR);
			$header = $r['message']['header'];
			if ($header['status_code'] !== 200) {
				Log::error('Musixmatch response failed: ', $r);
				abort(
					$header['status_code'],
					'Error loading results: ' . parent::getMXerror($header)
				);
			}
			$data = $r['message']['body']['track_list'];
			return response()->json([
				'html' => view('musixmatch.list', compact('data', 'header', 'country', 'typeName'))->render()
			]);
		} catch (ConnectionException | JsonException $th) {
			abort(500, 'Error loading charts: ' . self::matchMXError($th));
		}
	}
	public function get(int $id, string $type)
	{
		abort_if(
			!in_array($type, ['subtitle', 'richsync', 'lyrics']),
			400,
			'Invalid lyric type request'
		);
		self::generateToken();
		$query = self::$query;
		$query['usertoken'] = Session::get('mx_token');
		$query['commontrack_id'] = $id;
		unset($query['f_has_lyrics'], $query['page_size']);
		try {
			$r = Http::retry(2, 5000, throw: false)->timeout(25000)
				->withHeaders(self::MX_HEADER)
				->get(self::$url . 'track.' . $type . '.get', $query)
				->json(null, null, JSON_THROW_ON_ERROR);
			$header = $r['message']['header'];
			if ($header['status_code'] !== 200) {
				Log::error('Musixmatch response failed: ', $r);
				abort(
					$header['status_code'],
					'Error loading results: ' . parent::getMXerror($header)
				);
			}
			$data = $r['message']['body'][$type];
			abort_if($data['restricted'] === true, 403, 'Lyric for this song is restricted');
			// if ($type === 'subtitle') {
			// 	abort_if(
			// 		$data['subtitle_id'] === parent::brokenMXResult['subtitle_id'] &&
			// 			Str::contains($data['subtitle_body'], parent::brokenMXResult['lyric'], true),
			// 		418,
			// 		'Broken lyrics detected, download aborted.'
			// 	);
			// } else if ($type === 'lyrics') {
			// 	abort_if(
			// 		$data['lyrics_id'] === parent::brokenMXResult['lyric_id'] &&
			// 			Str::contains($data['lyrics_body'], parent::brokenMXResult['lyric'], true),
			// 		418,
			// 		'Broken lyrics detected, download aborted.'
			// 	);
			// }
			$lyrics = match ($type) {
				'subtitle' => [
					'content' => $data['subtitle_body'],
					'id' => $data['subtitle_id'],
					'duration' => gmdate('i:s', $data['subtitle_length'])
				],
				'richsync' => [
					'content' => self::richsync(parent::decodeJson($data['richsync_body'])),
					'id' => $data['richsync_id'],
					'duration' => gmdate('i:s', $data['richsync_length'])
				],
				default => ['content' => $data['lyrics_body']]
			};
			return response()->json($lyrics);
		} catch (ConnectionException | JsonException $th) {
			abort(500, 'Error retrieving lyric: ' . self::matchMXError($th));
		}
	}
	private static function richsync(array $lrc): ?string
	{
		if (empty($lrc) || $lrc === false) return null;
		$richsync = '';
		$prevtime = 0;
		foreach ($lrc as $idx => $line) {
			if ($idx === 0) {
				$richsync .= ($line['ts'] > 3) ?
					'[' . parent::formatTime($line['ts'] - 3) . ']' :
					"[00:00.00]";
			} else {
				$richsync .= (($line['ts'] - $prevtime) > 9)
					? sprintf(
						"[%s]\n[%s]",
						parent::formatTime($prevtime + 3),
						parent::formatTime($line['ts'] - 3)
					) : '[' . parent::formatTime($line['ts']) . ']';
			}
			foreach ($line['l'] as $word) {
				if ($word['c'] === ' ') {
					$richsync .= ' ';
					continue;
				}
				$richsync .= sprintf(
					"<%s>%s",
					parent::formatTime($line['ts'] + $word['o']),
					$word['c']
				);
			}
			$formattedTime = parent::formatTime($line['te']);
			$richsync .= '<' . $formattedTime . '>' .
				(env('MINILYRICS_COMPATIBLE', false) ? ' <' . $formattedTime . '>' : '') .
				PHP_EOL;
			$prevtime = $line['te'];
			if ($idx === count($lrc) - 1)
				$richsync .= '[' . parent::formatTime($line['te'] + 0.01) . ']' . PHP_EOL;
		}
		return $richsync;
	}
	public static function generateToken(): void
	{
		if (!Session::has('mx_token')) {
			$r = Http::retry(2, 5000, throw: false)->timeout(25000)->get(
				'https://apic-appmobile.musixmatch.com/ws/1.1/token.get',
				['app_id' => 'mac-ios-v2.0']
			)->json(null, null, JSON_THROW_ON_ERROR);
			$header = $r['message']['header'];
			abort_if(
				$header['status_code'] !== 200,
				$header['status_code'],
				'Error retrieving token: ' . parent::getMXerror($header)
			);
			$body = $r['message']['body'];
			if (array_key_exists('user_token', $body)) {
				if (in_array($body['user_token'], parent::blacklistedTokens)) {
					Log::warning('Blacklisted Musixmatch token: ' . $body['user_token']);
					abort_if(
						empty(env('MUSIXMATCH_TOKEN')),
						500,
						'Blacklisted Musixmatch token, no fallback token found'
					);
					Session::put('mx_token', env('MUSIXMATCH_TOKEN'));
				} else Session::put('mx_token', $body['user_token']);
			} else {
				abort_if(
					empty(env('MUSIXMATCH_TOKEN')),
					500,
					'Failed to generate Musixmatch token, no fallback token found'
				);
				Session::put('mx_token', env('MUSIXMATCH_TOKEN'));
			}
		}
	}
	public static function matchMXError(mixed $ex): string
	{
		Log::error($ex);
		return match (get_class($ex)) {
			JsonException::class => "Malformed response ({$ex->getMessage()})",
			ConnectionException::class => "Musixmatch connection error, {$ex->getMessage()}",
			default => "Musixmatch unexpected error"
		};
	}
	public static function getArt(array $albumArt): string|null
	{
		foreach ($albumArt as $art) {
			if (!empty($art)) return $art;
		}
		return null;
	}
}
