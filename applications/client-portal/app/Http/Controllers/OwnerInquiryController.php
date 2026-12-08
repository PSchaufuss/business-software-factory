<?php

namespace App\Http\Controllers;

use App\Models\Inquiry;
use Illuminate\Http\RedirectResponse;
use Illuminate\View\View;

class OwnerInquiryController extends Controller
{
    public function index(): View
    {
        return view('owner.inquiries.index', [
            'inquiries' => Inquiry::query()->latest()->paginate(20),
        ]);
    }

    public function show(Inquiry $inquiry): View
    {
        return view('owner.inquiries.show', compact('inquiry'));
    }

    public function destroy(Inquiry $inquiry): RedirectResponse
    {
        $inquiry->delete();

        return redirect()->route('owner.inquiries.index')->with('status', 'Inquiry deleted.');
    }
}
