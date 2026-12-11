<?php

namespace App\Http\Controllers;

use App\Http\Requests\{AdvancedSearchRequest, BasicSearchRequest};
use Illuminate\Http\Request;
use Illuminate\Http\Client\{ConnectionException, RequestException};
use Illuminate\Support\Facades\{Http, Log};
use Symfony\Component\Yaml\{Yaml, Exception\ParseException};
use JsonException;

class LRCLibController extends Controller
{
	public static string $url = 'https://lrclib.net/api/search';
	public function standard(BasicSearchRequest $request)
	{
		try {
			$data = Http::retry(2, 100)->timeout(25000)->withHeaders(parent::APP_HEADER)
				->get(self::$url, ['q' => $request['query']])
				->json(null, null, JSON_THROW_ON_ERROR);
			return response()->json(['html' => view('lrclib.list', compact('data'))->render()]);
		} catch (ConnectionException | JsonException | RequestException $th) {
			abort(
				(get_class($th) === RequestException::class) ? $th->response->status() : 500,
				'Error loading results: ' . self::matchError($th)
			);
		}
	}
	public function advanced(AdvancedSearchRequest $request)
	{
		try {
			$data = Http::retry(2, 100)->timeout(25000)->withHeaders(parent::APP_HEADER)
				->get(self::$url, [
					'track_name' => $request['title'],
					'artist_name' => $request['artist'],
					'album_name' => $request['album']
				])->json(null, null, JSON_THROW_ON_ERROR);
			return response()->json(['html' => view('lrclib.list', compact('data'))->render()]);
		} catch (ConnectionException | JsonException | RequestException $th) {
			abort(
				(get_class($th) === RequestException::class) ? $th->response->status() : 500,
				'Error loading results: ' . self::matchError($th)
			);
		}
	}
	public function convert(Request $req)
	{
		$req->validate(['content' => 'required']);
		$prevtime = 0;
		try {
			$yaml = Yaml::parse($req['content']);
			$meta = [
				'ti' => $yaml['metadata']['title'],
				'ar' => $yaml['metadata']['artist'],
				'al' => array_key_exists('album', $yaml['metadata']) ? $yaml['metadata']['album'] : '',
				'length' => array_key_exists('duration_ms', $yaml['metadata']) ? gmdate('i:s', round($yaml['metadata']['duration_ms'] / 1000, 0, PHP_ROUND_HALF_UP)) : '00:00',
				'offset' => array_key_exists('offset_ms', $yaml['metadata']) ? $yaml['metadata']['offset_ms'] : 0,
				'by' => 'LRCLib',
				've' => $yaml['version']
			];
			$lyricsfile = '';
			foreach ($meta as $key => $value)
				$lyricsfile .= sprintf("[%s:%s]\n", $key, $value);
			foreach ($yaml['lines'] as $idx => $line) {
				if ($idx === 0) {
					if ($line['start_ms'] > 3000)
						$lyricsfile .= "[" . parent::formatTime(($line['start_ms'] - mt_rand(2400, 3000)), true) . "]";
					else $lyricsfile .= "[00:00.00]";
				} else if (($line['start_ms'] - $prevtime) > 9000) {
					$lyricsfile .= sprintf(
						"[%s]\n[%s]",
						parent::formatTime(($prevtime + mt_rand(2400, 3600)), true),
						parent::formatTime(($line['start_ms'] - mt_rand(2400, 3600)), true)
					);
				} else $lyricsfile .= "[" . parent::formatTime($line['start_ms'], true) . "]";
				if (array_key_exists('words', $line)) {
					foreach ($line['words'] as $word) {
						$lyricsfile .= sprintf(
							"<%s>%s",
							parent::formatTime($word['start_ms'], true),
							$word['text']
						);
					}
				} else $lyricsfile .= $line['text'];
				if (array_key_exists('end_ms', $line)) {
					$prevtime = $line['end_ms'];
					$formattedTime = parent::formatTime($line['end_ms'], true);
					$lyricsfile .= '<' . $formattedTime . '>' . (env('MINILYRICS_COMPATIBLE', false)
						? ' <' . $formattedTime . '>'
						: '') . PHP_EOL;
					if ($idx === count($yaml['lines']) - 1)
						$lyricsfile.='['.$formattedTime.']';
				} else $lyricsfile .= PHP_EOL;
			}
			return response()->json([
				'instrumental' => array_key_exists('instrumental', $yaml['metadata']) && $yaml['metadata']['instrumental'] == true,
				'lrc' => $lyricsfile
			]);
		} catch (ParseException $e) {
			Log::error($e);
			abort(500, 'Oops, there was an error in word-by-word lyric content');
		}
	}
	private static function matchError(mixed $ex): string
	{
		Log::error($ex);
		return match (get_class($ex)) {
			JsonException::class => "Malformed response ({$ex->getMessage()})",
			ConnectionException::class => "LRCLib connection error, {$ex->getMessage()}",
			RequestException::class => "LRCLib HTTP Error {$ex->response->status()}",
			default => "LRCLib unexpected error"
		};
	}
}
