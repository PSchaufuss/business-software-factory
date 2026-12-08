<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreInquiryRequest;
use App\Models\Inquiry;
use Illuminate\Http\RedirectResponse;
use Illuminate\View\View;

class InquiryController extends Controller
{
    public function create(): View
    {
        return view('inquiries.create');
    }

    public function store(StoreInquiryRequest $request): RedirectResponse
    {
        Inquiry::create($request->validated());

        return redirect()->route('inquiries.thank-you');
    }

    public function thankYou(): View
    {
        return view('inquiries.thank-you');
    }
}
