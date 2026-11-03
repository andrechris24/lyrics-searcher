<?php

namespace App\Http\Controllers;

use App\Http\Requests\BasicOffsetRequest;
use Illuminate\Support\Facades\{Http, Log, Request};
use Illuminate\Http\Request as FormRequest;
use Illuminate\Http\Client\{ConnectionException, RequestException};
use JsonException;

class DeezerController extends Controller
{
	public function search(BasicOffsetRequest $req)
	{
		try {
			$r = Http::retry(3, 100)->timeout(25000)->get(
				'https://api.deezer.com/search/track',
				['limit' => 20, 'q' => $req['query'], 'index' => $req['offset'] ?? 0]
			)->json(null, null, JSON_THROW_ON_ERROR);
			return response()->json(['html' => view('deezer.list', $r)->render()]);
		} catch (ConnectionException | JsonException | RequestException $th) {
			Log::error($th);
			abort(
				(get_class($th) === RequestException::class) ? $th->response->status() : 500,
				'Error loading results: ' . match (get_class($th)) {
					JsonException::class => "Malformed response ({$th->getMessage()})",
					ConnectionException::class => "Deezer API connection error, {$th->getMessage()}",
					RequestException::class => "Deezer API error {$th->response->status()}",
					default => "Deezer unexpected error"
				}
			);
		}
	}
	public function get(int $id)
	{
		abort_if(
			empty(env('PAXSENIX_TOKEN')),
			401,
			'API token is required for Deezer requests'
		);
		try {
			$r = Http::retry(2, 100)->timeout(25000)->withHeaders([
				'Authorization' => 'Bearer ' . env('PAXSENIX_TOKEN')
			])->get(parent::$paxsenix_url . 'lyrics/deezer', ['id' => $id])
				->json(null, null, JSON_THROW_ON_ERROR);
			if ($r['ok'] === false) {
				Log::error('Deezer API error (User Agent: ' . Request::userAgent() . ')', $r);
				abort(500, 'Oops, something went wrong with Deezer API. Please try again later.');
			}
			if (empty($r['synchronizedLines'])) $synced = null;
			else {
				$prevtime = 0;
				$synced = $lastTime = '';
				foreach ($r['synchronizedLines'] as $idx => $line) {
					if (($line['milliseconds'] - $prevtime) > 5000 && $idx !== 0)
						$synced .= sprintf("[%s]\n", parent::formatTime($prevtime, true));
					$synced .= $line['lrcTimestamp'] .= $line['line'] . PHP_EOL;
					if ($idx === count($r['synchronizedLines']) - 1) {
						$lastTime = '[' . parent::formatTime($line['milliseconds'] + $line['duration'], true) . ']';
						$synced .= $lastTime;
					}
					$prevtime = $line['milliseconds'] + $line['duration'];
				}
			}
			if (empty($r['synchronizedWordByWordLines'])) $wbw = null;
			else {
				$prevtime = 0;
				$wbw = '';
				foreach ($r['synchronizedWordByWordLines'] as $idx => $line) {
					if ($idx === 0) {
						$wbw .= ($line['start'] <= 3000)
							? '[00:00.00]'
							: "[" . parent::formatTime($line['start'] - mt_rand(2400, 3000), true) . "]";
					} elseif (($line['start'] - $prevtime) > 9000) {
						$wbw .= sprintf(
							"[%s]\n[%s]",
							parent::formatTime($prevtime + mt_rand(2400, 3600), true),
							parent::formatTime($line['start'] - mt_rand(2400, 3600), true)
						);
					} else $wbw .= '[' . parent::formatTime($line['start'], true) . ']';
					$wordCounts = count($line['words']);
					foreach ($line['words'] as $wordIdx => $syl)
						$wbw .= self::mergeSyl($syl, $wordIdx, $wordCounts);
					$wbw .= (env('MINILYRICS_COMPATIBLE', false) ? ' <' . parent::formatTime($line['end'], true) . '>' : '') . PHP_EOL;
					if ($idx === count($r['synchronizedWordByWordLines']) - 1)
						$wbw .= $lastTime ?? '[' . parent::formatTime($line['end'] + 1, true) . ']' . PHP_EOL;
					$prevtime = $line['end'];
				}
			}
			return response()->json([
				'plain' => $r['text'],
				'synced' => $synced,
				'wbw' => $wbw,
				'id' => $r['id'],
				'writer' => $r['writers'],
				'copyright' => $r['copyright'],
				'license' => $r['licence']
			]);
		} catch (ConnectionException | JsonException | RequestException $th) {
			abort(
				(get_class($th) === RequestException::class) ? $th->response->status() : 500,
				'Error retrieving lyric: ' . parent::lyricallyError($th, 'paxsenix')
			);
		}
	}
	public function download(FormRequest $req)
	{
		abort_if(
			empty(env('PAXSENIX_TOKEN')),
			401,
			'API token is required for Deezer requests'
		);
		$req->validate(
			['url' => 'required|url',  'quality' => 'required|in:128kbps,320kbps,flac']
		);
		try {
			$r = Http::retry(2, 100)->timeout(25000)
				->withHeaders(['Authorization' => 'Bearer ' . env('PAXSENIX_TOKEN')])->get(
					parent::$paxsenix_url . 'dl/deezer',
					['url' => $req['url'], 'quality' => $req['quality']]
				)->json(null, null, JSON_THROW_ON_ERROR);
			if ($r['ok'] === false) {
				Log::error('Deezer API error: ', $r);
				abort(
					500,
					'Oops, something went wrong while downloading song. Please try again later.'
				);
			}
			return response()->json($r);
		} catch (ConnectionException | JsonException | RequestException $e) {
			abort(
				(get_class($e) === RequestException::class) ? $e->response->status() : 500,
				'Download failed: ' . parent::lyricallyError($e, 'paxsenix')
			);
		}
	}
	private static function mergeSyl(array $syl, int $wordIdx, int $wordCounts): string
	{
		$part = sprintf("<%s>%s", parent::formatTime($syl['start'], true), $syl['word']);
		if ($wordIdx < $wordCounts - 1) $part .= ' ';
		else if ($wordIdx === $wordCounts - 1)
			$part .= sprintf("<%s> ", parent::formatTime($syl['end'], true));
		return $part;
	}
}
