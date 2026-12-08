<?php

namespace App\Http\Controllers;

use App\Http\Requests\ClarifyInquiryRequest;
use App\Http\Requests\StartInquiryRequest;
use App\Http\Requests\StoreInquiryRequest;
use App\Models\Inquiry;
use App\Support\InquiryQuestions;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class InquiryController extends Controller
{
    public function create(Request $request): View
    {
        return view('inquiries.create', ['answers' => $request->session()->get('inquiry.step1', [])]);
    }

    public function start(StartInquiryRequest $request): RedirectResponse
    {
        $request->session()->put('inquiry.step1', $request->validated());
        $request->session()->forget('inquiry.step2');

        return redirect()->route('inquiries.details');
    }

    public function details(Request $request): View|RedirectResponse
    {
        $answers = $request->session()->get('inquiry.step1');
        if (! $answers) {
            return redirect()->route('inquiries.create');
        }

        return view('inquiries.details', [
            'questions' => InquiryQuestions::forAnswers($answers),
            'clarifications' => $request->session()->get('inquiry.step2.clarifications', []),
        ]);
    }

    public function clarify(ClarifyInquiryRequest $request): RedirectResponse
    {
        if (! $request->session()->has('inquiry.step1')) {
            return redirect()->route('inquiries.create');
        }

        $request->session()->put('inquiry.step2', $request->validated());

        return redirect()->route('inquiries.review');
    }

    public function review(Request $request): View|RedirectResponse
    {
        if (! $request->session()->has('inquiry.step1') || ! $request->session()->has('inquiry.step2')) {
            return redirect()->route('inquiries.create');
        }

        return view('inquiries.review', [
            'answers' => $request->session()->get('inquiry.step1'),
            'questions' => InquiryQuestions::forAnswers($request->session()->get('inquiry.step1')),
            'clarifications' => $request->session()->get('inquiry.step2.clarifications', []),
        ]);
    }

    public function store(StoreInquiryRequest $request): RedirectResponse
    {
        if (! $request->session()->has('inquiry.step1') || ! $request->session()->has('inquiry.step2')) {
            return redirect()->route('inquiries.create');
        }

        Inquiry::create(array_merge(
            $request->session()->get('inquiry.step1'),
            $request->session()->get('inquiry.step2'),
            $request->validated(),
        ));
        $request->session()->forget(['inquiry.step1', 'inquiry.step2']);

        return redirect()->route('inquiries.thank-you');
    }

    public function thankYou(): View
    {
        return view('inquiries.thank-you');
    }
}
